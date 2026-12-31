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
      owner: "guest",
    });
  });
  const app = await context.newPage();
  app.setDefaultTimeout(12000);
  await app.goto(`http://127.0.0.1:${port}/#library`);
  await app.locator(".book").waitFor();
  await app.locator("header").getByText("Рус", { exact: true }).click();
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
        "guest",
        await previewMigration("guest", signal),
        signal,
        db,
      );
    window.read = async () => {
      const state = await readCutover("guest", db);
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
  await app.getByText(/Библиотека изменилась в другой вкладке/).waitFor();
  assert.equal(await app.locator(".book").count(), 0);
  assert.equal(
    await app.evaluate(async () => (await import("/src/store.ts")).db.isOpen()),
    false,
  );
  await legacy.reload();
  const edit = (reflection) =>
    legacy.evaluate(async (value) => {
      const { db } = await import("/src/store.ts");
      return db.books.update(["guest", "a"], { reflection: value });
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
  await app.getByRole("button", { name: "Обновить страницу" }).click();
  await app.locator(".book").waitFor();
  assert.deepEqual(await current.evaluate(() => window.read()), [4, "second"]);
  await app.evaluate(async () => {
    const { list, db } = await import("/src/store.ts");
    const { changeLibraryBook } = await import("/src/bookChange.ts");
    if (db.verno !== 4) throw Error("wrong schema");
    const [before] = await list("guest");
    await changeLibraryBook("guest", before, {
      ...before,
      reflection: "third",
    });
  });
  assert.deepEqual(await current.evaluate(() => window.read()), [4, "third"]);
  // A physically incomplete snapshot must not be mistaken for an empty shelf.
  await current.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    await db.table("copies").delete(["guest", "a"]);
  });
  await app.reload();
  await app.getByText(/Не удалось проверить полку/).waitFor();
  assert.equal(await app.locator(".book").count(), 0);
  assert.equal(
    await legacy.evaluate(async () => {
      const { list } = await import("/src/store.ts");
      return (await list("guest"))[0].reflection;
    }),
    "third",
  );
  await current.evaluate(async () => (await window.prepare())());
  await app.reload();
  await app.locator(".book").waitFor();
  assert.deepEqual(await current.evaluate(() => window.read()), [4, "third"]);
  console.log(
    "PASS upgrade notice, legacy edits, v4 recovery, incomplete snapshot and retry",
  );
} finally {
  await browser.close();
}
