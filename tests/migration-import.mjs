import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { zipSync } from "fflate";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const old = await context.newPage();
  for (const tab of [page, old])
    await tab.goto(`http://127.0.0.1:${port}/icon.svg`);
  const fixture = await readFile("tests/fixtures/library-v1.zip");
  const payload = await page.evaluate(
    async (bytes) => {
      const { parseBackup } = await import("/src/parseBackup.ts");
      const { encodeLibrary } = await import("/src/backupFormat.ts");
      const books = await parseBackup(
        new File([new Uint8Array(bytes)], "old.zip"),
      );
      return [...(await encodeLibrary(books))];
    },
    [...fixture],
  );
  const zip = zipSync({ "library.json": new Uint8Array(payload) });
  const { incoming, original, other } = await page.evaluate(
    async (bytes) => {
      const { parseBackup } = await import("/src/parseBackup.ts");
      const {
        prepareCutover,
        prepareCutoverImport,
        readCutover,
        rehearsalDatabase,
      } = await import("/src/migrationCutover.ts");
      const { runMigration } = await import("/src/migrationJob.ts");
      const owner = "guest";
      const incoming = await parseBackup(
        new File([new Uint8Array(bytes)], "v2.zip"),
      );
      const original = [
        { ...incoming[0], reflection: "local" },
        { ...incoming[1], loan: "local" },
        { ...incoming[2], id: "local-only" },
      ];
      const other = { ...original[0], owner: "other", reflection: "private" };
      const rows = original.map((book) => ({ ...book, owner }));
      const db = rehearsalDatabase(3);
      await db.table("books").bulkAdd([...rows, other]);
      await db.table("previous").put([original[2]], "other");
      db.close();
      const signal = new AbortController().signal;
      await (
        await prepareCutover(
          owner,
          await runMigration({ owner, rows }, signal),
          signal,
        )
      )();
      window.prepare = async (mode) => {
        window.controller = new AbortController();
        const request =
          mode === "undo"
            ? "undo"
            : {
                books: incoming,
                expected: original,
                replace: mode === "replace",
                choices: new Map([
                  [incoming[0].id, "incoming"],
                  [incoming[1].id, "keep"],
                ]),
              };
        window.commit = await prepareCutoverImport(
          owner,
          request,
          window.controller.signal,
        );
      };
      window.version = async () => (await readCutover(owner)).version;
      return { incoming, original, other };
    },
    [...zip],
  );
  await old.evaluate(async () => {
    const { rehearsalDatabase } = await import("/src/migrationCutover.ts");
    const { applyUndo } = await import("/src/store.ts");
    window.legacy = async (action) => {
      const db = rehearsalDatabase(3);
      const books = db.table("books"),
        previous = db.table("previous");
      try {
        if (action === "undo")
          return await db.transaction("rw", books, previous, () =>
            applyUndo(db, "guest"),
          );
        if (action === "edit" || action === "revert")
          return await books.update(["guest", "copy-a"], {
            reflection: action === "edit" ? "from v3" : "local",
          });
        if (action === "changeBackup") {
          const saved = await previous.get("guest");
          saved[0].reflection = "changed backup";
          return await previous.put(saved, "guest");
        }
        return [
          await books.toArray(),
          await previous.get("guest"),
          await previous.get("other"),
        ];
      } finally {
        db.close();
      }
    };
  });
  const legacy = (action) => old.evaluate((a) => window.legacy(a), action);
  const prepare = (mode) => page.evaluate((m) => window.prepare(m), mode);
  const commit = () => page.evaluate(() => window.commit());
  async function check(books, previous, version = 4) {
    assert.deepEqual(await legacy(), [
      [...books.map((b) => ({ ...b, owner: "guest" })), other],
      previous,
      [original[2]],
    ]);
    assert.equal(await page.evaluate(() => window.version()), version);
  }
  await prepare("merge");
  await commit();
  const merged = [incoming[0], original[1], incoming[2], original[2]];
  await check(merged, original);
  await prepare("undo");
  await commit();
  await check(original);
  await prepare("replace");
  await legacy("edit");
  await assert.rejects(commit(), /stale/);
  await check(
    [{ ...original[0], reflection: "from v3" }, ...original.slice(1)],
    undefined,
    3,
  );
  await legacy("revert");
  await check(original);
  await prepare("replace");
  assert.equal(
    await page.evaluate(async () => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args);
        if (this.name === "books")
          request.addEventListener("success", () => window.controller.abort(), {
            capture: true,
          });
        return request;
      };
      try {
        return await window.commit().catch((error) => error.name);
      } finally {
        IDBObjectStore.prototype.put = put;
      }
    }),
    "AbortError",
  );
  await check(original);
  await prepare("replace");
  await commit();
  await check(incoming, original);
  await prepare("undo");
  await legacy("changeBackup");
  await assert.rejects(commit(), /stale/);
  const changed = structuredClone(original);
  changed[0].reflection = "changed backup";
  await check(incoming, changed);
  await prepare("undo");
  await legacy("edit");
  await assert.rejects(commit(), /stale/);
  const edited = structuredClone(incoming);
  edited[0].reflection = "from v3";
  await check(edited, changed, 3);
  await legacy("undo");
  await check(changed, undefined, 3);
  console.log(
    "PASS ZIP v2 merge, undo, interrupted replacement and stale undo across v3/v4",
  );
} finally {
  await browser.close();
}
