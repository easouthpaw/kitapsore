import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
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
  await app.locator(".book").click();
  await app.locator('textarea[name="quote"]').fill("Pending quote");
  await app.locator('input[name="note"]').fill("Pending note");
  const editor = await context.newPage();
  await editor.setViewportSize({ width: 360, height: 740 });
  await editor.goto(`http://127.0.0.1:${port}/#library`);
  await editor.locator(".book").click();
  await editor.getByRole("button", { name: "Изменить", exact: true }).click();
  await editor.locator(".fields input").first().fill("Unfinished title");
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
  const draft = await app.getByLabel("Черновик").inputValue();
  assert.match(draft, /Pending quote/);
  assert.match(draft, /Pending note/);
  assert.doesNotMatch(draft, /Unfinished title/);
  const downloading = editor.waitForEvent("download");
  await editor.getByRole("button", { name: /Скачать черновик/ }).click();
  const text = await readFile(await (await downloading).path(), "utf8");
  assert.match(text, /Unfinished title/);
  assert.doesNotMatch(text, /Pending note/);
  assert.ok(
    await editor.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await editor.close();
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
  await app.waitForURL(/#library\/a/);
  await app.locator('textarea[name="quote"]').waitFor();
  await app.keyboard.press("Escape");
  await app.waitForURL(/#library$/);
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
  const pending = app.waitForEvent("download");
  await app.getByRole("button", { name: /Скачать исходные книги/ }).click();
  const zip = await readFile(await (await pending).path());
  const backup = JSON.parse(strFromU8(unzipSync(zip)["library.json"]));
  assert.deepEqual(
    backup.books.map((b) => b.reflection),
    ["third"],
  );
  const repair = app.getByRole("button", { name: "Восстановить полку" });
  await current.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    await db.table("manifests").update("guest", { "counts.copies": 2 });
  });
  await repair.click();
  await app.getByText(/Исходных книг недостаточно/).waitFor();
  await current.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    await db.table("manifests").update("guest", { "counts.copies": 1 });
  });
  await repair.click();
  await app.locator(".book").waitFor();
  assert.deepEqual(await current.evaluate(() => window.read()), [4, "third"]);
  console.log(
    "PASS upgrade notice, legacy edits, v4 recovery, incomplete snapshot and retry",
  );
} finally {
  await browser.close();
}
