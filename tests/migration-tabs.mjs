import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
  const context = await browser.newContext();
  const legacy = await context.newPage();
  const current = await context.newPage();
  for (const page of [legacy, current])
    await page.goto(`http://127.0.0.1:${port}/icon.svg`);
  await legacy.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    await db.books.add({
      ...schema.parse({ id: "a", title: "Book" }),
      owner: "reader",
    });
  });
  await current.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    const { snapshotStores } = await import("/src/migrationStore.ts");
    const { prepareCutover, readCutover } =
      await import("/src/migrationCutover.ts");
    const { previewMigration } = await import("/src/migrationJob.ts");
    db.version(4).stores(snapshotStores);
    await db.open();
    const signal = new AbortController().signal;
    window.prepare = async () =>
      prepareCutover(
        "reader",
        await previewMigration("reader", signal),
        signal,
        db,
      );
    window.read = async () => {
      const state = await readCutover("reader", db);
      return [
        state.version,
        state.version === 4
          ? state.library.copies[0].reflection
          : state.books[0].reflection,
      ];
    };
    await (
      await window.prepare()
    )();
  });
  assert.equal(
    await legacy.evaluate(async () =>
      (await import("/src/store.ts")).db.isOpen(),
    ),
    false,
  );
  assert.deepEqual(await current.evaluate(() => window.read()), [4, ""]);
  await legacy.reload();
  const edit = (reflection) =>
    legacy.evaluate(async (value) => {
      const { db } = await import("/src/store.ts");
      return db.books.update(["reader", "a"], { reflection: value });
    }, reflection);
  assert.equal(await edit("first"), 1);
  assert.deepEqual(await current.evaluate(() => window.read()), [3, "first"]);
  await current.evaluate(async () => {
    window.commit = await window.prepare();
  });
  assert.equal(await edit("second"), 1);
  await assert.rejects(
    current.evaluate(() => window.commit()),
    /stale/,
  );
  assert.deepEqual(await current.evaluate(() => window.read()), [3, "second"]);
  await current.evaluate(async () => (await window.prepare())());
  assert.deepEqual(await current.evaluate(() => window.read()), [4, "second"]);
  console.log(
    "PASS open v3 tab, upgrade, legacy edits, stale rejection and v4 recovery",
  );
} finally {
  await browser.close();
}
