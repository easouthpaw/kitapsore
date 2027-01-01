import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
  const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
  page.setDefaultTimeout(12000);
  await page.goto(`http://127.0.0.1:${port}/#settings`);
  const button = (name) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  await page.locator("header").getByText("Рус", { exact: true }).click();
  await button(/Открыть пример/).click();
  await button("Объединить").click();
  await page.getByText(/Добавлено книг: 12/).waitFor();
  await page.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    await db.books.add({
      ...schema.parse({ id: "other", title: "Private" }),
      owner: "other",
    });
  });
  const mode = button(/Режим хранения/);
  const activate = button(/включить v4/);
  const backup = async () => {
    await mode.click();
    const pending = page.waitForEvent("download");
    await button(/Скачать ZIP перед переходом/).click();
    const zip = await readFile(await (await pending).path());
    const { books } = JSON.parse(strFromU8(unzipSync(zip)["library.json"]));
    assert.equal(books.length, 12);
    assert.ok(!books.some((book) => book.title === "Private"));
    await activate.waitFor();
  };
  const edit = (value) =>
    page.evaluate(async (value) => {
      const { list } = await import("/src/store.ts");
      const { changeLibraryBook } = await import("/src/bookChange.ts");
      const [first] = await list("guest");
      await changeLibraryBook("guest", first, { ...first, reflection: value });
    }, value);
  const state = () =>
    page.evaluate(async () => {
      const { db, list, sections } = await import("/src/store.ts");
      const { readCutover } = await import("/src/migrationCutover.ts");
      const rows = await list("guest");
      const other = await list("other");
      const counts =
        db.verno === 4
          ? await Promise.all(
              sections.map((name) =>
                db.table(name).where("owner").equals("guest").count(),
              ),
            )
          : [];
      const version =
        db.verno === 4 ? (await readCutover("guest", db)).version : 3;
      return {
        native: db.backendDB().version,
        version,
        books: rows.length,
        note: rows[0].reflection,
        other: other[0].title,
        counts,
      };
    });
  await backup();
  await button("Отмена").click();
  assert.equal((await state()).native, 30);
  await backup();
  await edit("after backup");
  await activate.click();
  await page.getByText(/Полка изменилась/).waitFor();
  assert.equal((await state()).native, 30);
  await button("Отмена").click();
  const switchAndReload = async (action) => {
    await Promise.all([page.waitForEvent("domcontentloaded"), action.click()]);
    await mode.waitFor();
  };
  await backup();
  await switchAndReload(activate);
  const upgraded = await state();
  assert.equal(upgraded.version, 4);
  assert.equal(upgraded.note, "after backup");
  assert.equal(upgraded.counts[3], 12);
  await edit("new in v4");
  assert.equal((await state()).version, 4);
  await page.evaluate(async () => {
    const { db, list, differences } = await import("/src/store.ts");
    const { readProfileShelf } = await import("/src/migrationCutover.ts");
    for (const owner of ["guest", "other"]) {
      const original = await list(owner);
      const shelf = await readProfileShelf(
        db,
        owner,
        new AbortController().signal,
      );
      if (
        original.length !== shelf.length ||
        shelf.some(
          (book, index) =>
            "owner" in book ||
            "editionId" in book ||
            differences(book, original[index]).length,
        )
      )
        throw Error("shelf mismatch");
    }
  });
  await page.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    const { previewMigration } = await import("/src/migrationJob.ts");
    const { prepareCutover } = await import("/src/migrationCutover.ts");
    if (await db.table("manifests").get("other"))
      throw Error("other profile switched");
    const signal = new AbortController().signal;
    const snapshot = await previewMigration("other", signal);
    const commit = await prepareCutover("other", snapshot, signal, db);
    await commit();
  });
  await mode.click();
  await switchAndReload(button("Вернуться к v3"));
  assert.equal(
    await page.evaluate(async () => {
      const { db } = await import("/src/store.ts");
      const { readCutover } = await import("/src/migrationCutover.ts");
      return (await readCutover("other", db)).version;
    }),
    4,
  );
  assert.deepEqual(await state(), {
    native: 40,
    version: 3,
    books: 12,
    note: "new in v4",
    other: "Private",
    counts: [0, 0, 0, 0, 0],
  });
  await edit("changed after rollback");
  await backup();
  await switchAndReload(activate);
  const result = await state();
  assert.equal(result.version, 4);
  assert.equal(result.note, "changed after rollback");
  console.log(
    "PASS settings ZIP, cancellation, stale backup, v4 edits, profile rollback and reactivation",
  );
} finally {
  await browser.close();
}
