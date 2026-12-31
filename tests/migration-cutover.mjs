import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const context = await browser.newContext();
  async function tab() {
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/icon.svg`);
    await page.evaluate(async () => {
      const { rehearsalDatabase, prepareCutover, readCutover } =
        await import("/src/migrationCutover.ts");
      const { splitLibrary } = await import("/src/migration.ts");
      window.legacy = async (fn) => {
        const db = rehearsalDatabase(3);
        try {
          return await fn(db);
        } finally {
          db.close();
        }
      };
      window.prepare = async () => {
        const rows = await window.legacy((db) =>
          db.table("books").where("owner").equals("guest").toArray(),
        );
        const snapshot = splitLibrary("guest", rows);
        window.commit = await prepareCutover(
          "guest",
          snapshot,
          new AbortController().signal,
        );
      };
      window.read = readCutover;
    });
    return page;
  }
  const old = await tab();
  await old.evaluate(async () => {
    const { schema } = await import("/src/book.ts");
    const book = schema.parse({
      id: "copy",
      title: "Test",
      reflection: "first",
      cover: "data:image/png;base64,AQID",
    });
    await window.legacy(async (db) => {
      await db
        .table("books")
        .bulkAdd(["guest", "other"].map((owner) => ({ ...book, owner })));
      await db.table("previous").put([book], "guest");
      await db
        .table("backgrounds")
        .put({ kind: "reader", position: 42 }, "guest");
    });
  });
  const edit = (reflection) =>
    old.evaluate(
      (value) =>
        window.legacy((db) =>
          db.table("books").update(["guest", "copy"], { reflection: value }),
        ),
      reflection,
    );
  const page = await tab();
  await page.evaluate(() => window.prepare());
  assert.equal(await edit("second"), 1);
  await assert.rejects(
    page.evaluate(() => window.commit()),
    /stale/,
  );
  assert.equal(
    await page.evaluate(async () => (await window.read("guest")).reason),
    "inactive",
  );

  // Stop the renderer before the final put, while all five stores are dirty.
  const interrupted = await tab();
  await interrupted.evaluate(() => window.prepare());
  const waiting = interrupted.waitForEvent("console", {
    predicate: (msg) => msg.text() === "manifest pending",
    timeout: 10000,
  });
  await interrupted.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name !== "manifests") return put.apply(this, args);
      // Keep a real IDB request outstanding until the document is destroyed.
      const hold = () => {
        this.count().onsuccess = hold;
      };
      hold();
      console.log("manifest pending");
      return new EventTarget();
    };
    window.commit();
  });
  await waiting;
  await interrupted.close();
  assert.deepEqual(
    await page.evaluate(async () => {
      const { rehearsalDatabase } = await import("/src/migrationCutover.ts");
      const db = rehearsalDatabase(4);
      try {
        return await Promise.all(
          ["authors", "works", "editions", "copies", "media", "manifests"].map(
            (name) => db.table(name).count(),
          ),
        );
      } finally {
        db.close();
      }
    }),
    [0, 0, 0, 0, 0, 0],
  );
  const activate = () =>
    page.evaluate(async () => {
      await window.prepare();
      await window.commit();
      const result = await window.read("guest");
      return [
        result.version,
        result.library.copies[0].reflection,
        result.library.media[0].blob.size,
      ];
    });
  assert.deepEqual(await activate(), [4, "second", 3]);
  assert.equal(
    await page.evaluate(async () => (await window.read("other")).version),
    3,
  );
  assert.deepEqual(
    await old.evaluate(() =>
      window.legacy(async (db) => [
        (await db.table("books").get(["guest", "copy"])).reflection,
        (await db.table("previous").get("guest"))[0].reflection,
        (await db.table("backgrounds").get("guest")).position,
        (await db.table("books").get(["other", "copy"])).reflection,
      ]),
    ),
    ["second", "first", 42, "first"],
  );
  assert.equal(await edit("rollback"), 1);
  assert.deepEqual(
    await page.evaluate(async () => {
      const result = await window.read("guest");
      return [result.version, result.reason, result.books[0].reflection];
    }),
    [3, "invalidated", "rollback"],
  );
  assert.deepEqual(await activate(), [4, "rollback", 3]);
  console.log(
    "Atomic cutover, interrupted transaction and legacy client rollback passed",
  );
} finally {
  await browser.close();
}
