import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { holdMigration } from "./hold-migration.mjs";

const profile = await mkdtemp(join(tmpdir(), "kitapsore-crash-"));
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
const origin = `http://127.0.0.1:${port}`;
let context;
async function launch() {
  context = await chromium.launchPersistentContext(profile, {
    channel: process.env.CI ? "chromium" : "chrome",
  });
  const page = await context.newPage();
  await page.goto(origin + "/icon.svg");
  await page.evaluate(async () => {
    const { rehearsalDatabase, prepareCutover, readCutover } = await import(
      "/src/migrationCutover.ts"
    );
    const { splitLibrary } = await import("/src/migration.ts");
    window.openTest = rehearsalDatabase;
    window.read = readCutover;
    window.prepare = async () => {
      const db = rehearsalDatabase(3);
      try {
        const rows = await db.table("books").toArray();
        const preview = splitLibrary("guest", rows);
        window.commit = await prepareCutover(
          "guest",
          preview,
          new AbortController().signal,
        );
      } finally {
        db.close();
      }
    };
  });
  return page;
}

async function checkRollback(page) {
  assert.deepEqual(
    await page.evaluate(async () => {
      const result = await window.read("guest");
      const db = window.openTest(4);
      try {
        return [
          result.reason,
          result.books.length,
          result.books[0].reflection,
          result.books[0].cover ===
            "data:image/png;base64," + "AQID".repeat(350000),
          ...(await Promise.all(
            [
              "authors",
              "works",
              "editions",
              "copies",
              "media",
              "manifests",
            ].map((name) => db.table(name).count()),
          )),
        ];
      } finally {
        db.close();
      }
    }),
    ["inactive", 1, "original", true, 0, 0, 0, 0, 0, 0],
  );
}
try {
  let page = await launch();
  await page.evaluate(async () => {
    const { schema } = await import("/src/book.ts");
    const db = window.openTest(3);
    try {
      const book = schema.parse({
        id: "copy",
        title: "Test",
        author: "Author",
        reflection: "original",
        cover: "data:image/png;base64," + "AQID".repeat(350000),
      });
      await db.table("books").add({ ...book, owner: "guest" });
    } finally {
      db.close();
    }
    await window.prepare();
  });
  await context.close();
  page = await launch();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: 1024 });
  await page.evaluate(() => window.prepare());
  assert.equal(
    await page.evaluate(() => window.commit().catch((error) => error.name)),
    "QuotaExceededError",
  );
  await cdp.send("Storage.overrideQuotaForOrigin", { origin });
  await checkRollback(page);
  console.log("PASS migration quota rollback");
  await holdMigration(page);
  const closed = context.waitForEvent("close", { timeout: 15000 });
  await cdp.send("Browser.crash").catch((error) => {
    if (!/closed|crash/i.test(error.message)) throw error;
  });
  await closed;
  const reopened = await launch();
  await checkRollback(reopened);
  assert.deepEqual(
    await reopened.evaluate(async () => {
      await window.prepare();
      await window.commit();
      const result = await window.read("guest");
      return [result.version, result.library.media[0].blob.size];
    }),
    [4, 1050000],
  );
  console.log("PASS full browser crash, profile recovery and retry");
  // Reopen to discard Chromium's cached storage allowance before the import.
  await context.close();
  const target = await launch();
  const storage = await context.newCDPSession(target);
  await storage.send("Storage.overrideQuotaForOrigin", {
    origin,
    quotaSize: 1024,
  });
  await target.evaluate(async () => {
    const { prepareCutoverImport } = await import("/src/migrationCutover.ts");
    const { storedBook } = await import("/src/book.ts");
    window.replaceBook = async () => {
      const db = window.openTest(4);
      try {
        const original = storedBook(
          await db.table("books").get(["guest", "copy"]),
        );
        const commit = await prepareCutoverImport(
          "guest",
          {
            expected: [original],
            books: [{ ...original, id: "replacement", reflection: "imported" }],
            replace: true,
            choices: new Map(),
          },
          new AbortController().signal,
        );
        return commit().then(
          () => "saved",
          (error) => error.name,
        );
      } finally {
        db.close();
      }
    };
    window.inspectImport = async () => {
      const db = window.openTest(4);
      try {
        const rows = await db.table("books").toArray();
        const previous = await db.table("previous").get("guest");
        const result = await window.read("guest");
        return [
          result.version,
          rows.map((book) => [book.id, book.reflection]),
          (previous ?? []).map((book) => [book.id, book.reflection]),
          result.library?.media[0]?.blob.size,
        ];
      } finally {
        db.close();
      }
    };
  });
  try {
    assert.equal(
      await target.evaluate(() => window.replaceBook()),
      "QuotaExceededError",
    );
  } finally {
    await storage.send("Storage.overrideQuotaForOrigin", { origin });
  }
  assert.deepEqual(await target.evaluate(() => window.inspectImport()), [
    4,
    [["copy", "original"]],
    [],
    1050000,
  ]);
  assert.equal(await target.evaluate(() => window.replaceBook()), "saved");
  assert.deepEqual(await target.evaluate(() => window.inspectImport()), [
    4,
    [["replacement", "imported"]],
    [["copy", "original"]],
    1050000,
  ]);
  console.log("PASS v4 import quota rollback and retry with undo history");
} finally {
  await context?.close();
  await rm(profile, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}
