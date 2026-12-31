const integration = process.env.KS_INTEGRATION === "1";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(7000);
  const base = integration
    ? "http://127.0.0.1:5274/#"
    : "http://127.0.0.1:5173/#";
  await p.goto(base + "settings");
  await p.locator("header").getByText("Рус", { exact: true }).click();
  const box = p.locator(".library-data");
  await box.waitFor();
  assert.deepEqual(
    await p.evaluate(async () => {
      const { readBackup, createBackup } = await import("/src/backupJob.ts");
      const { librarySession, setLibraryOwner } =
        await import("/src/librarySession.ts");
      const { owner } = librarySession();
      const file = new File(["[]"], "legacy.json");
      const pending = [readBackup(owner, file, []), createBackup(owner)];
      setLibraryOwner("other-test-owner");
      setLibraryOwner(owner);
      return Promise.all(
        pending.map((job) =>
          job.then(
            () => "unexpected success",
            (error) => error.name,
          ),
        ),
      );
    }),
    ["AbortError", "AbortError"],
  );
  assert.equal(await box.locator("input[type=file]").isVisible(), false);
  await box.screenshot({ path: "test-results/backup-actions.png" });
  const choose = async (data) => {
    const [fc] = await Promise.all([
      p.waitForEvent("filechooser"),
      box.getByRole("button", { name: /Импортировать книги/ }).click(),
    ]);
    await fc.setFiles(data);
  };
  const sample = "public/KitapSore-sample.zip";
  const json = (rows) => ({
    name: "books.JSON",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(rows)),
  });
  const openSample = box.getByRole("button", { name: /Открыть пример/ });
  await openSample.click();
  await p.getByText(/Новых книг · 12/).waitFor();
  await p.getByText("Отмена", { exact: true }).click();
  await choose(sample);
  await p.getByText(/Новых книг · 12/).waitFor();
  await p.getByText("Объединить", { exact: true }).click();
  await box.getByText(/Добавлено книг: 12/).waitFor();
  await choose({
    name: "invalid.zip",
    mimeType: "application/zip",
    buffer: Buffer.from("wrong"),
  });
  await box.getByRole("alert").waitFor();
  await openSample.click();
  await p.getByText(/Совпадают · 12/).waitFor();
  await p.getByText("Отмена", { exact: true }).click();
  assert.equal(await box.getByRole("alert").count(), 0);
  await choose(
    json([
      { id: "q", title: "A" },
      { id: "q", title: "B" },
    ]),
  );
  await box.getByText(/повторяются/).waitFor();
  const original = { id: "one", title: "Replacement", reflection: "local" };
  const changed = { ...original, reflection: "incoming" };
  const merge = p.getByText("Объединить", { exact: true });
  const cancel = p.getByText("Отмена", { exact: true });
  const version = p.getByLabel("Версия · Replacement");
  const readState = () =>
    p.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const request = indexedDB.open("KitapSore");
        request.onsuccess = () => resolve(request.result);
      });
      const tx = db.transaction(["books", "previous"]);
      const rows = tx.objectStore("books").getAll();
      const previous = tx.objectStore("previous").get("guest");
      await new Promise((resolve) => {
        tx.oncomplete = resolve;
      });
      db.close();
      return [
        rows.result.map((b) => [b.id, b.reflection]),
        previous.result?.length,
      ];
    });
  await choose(json([original]));
  await merge.click();
  await box.getByText(/Добавлено книг: 1\b/).waitFor();
  const before = await readState();
  await choose(json([original]));
  await p.getByText(/Совпадают · 1/).waitFor();
  await merge.click();
  await choose(json([changed]));
  await version.waitFor();
  assert.ok(await merge.isDisabled());
  await p.getByText(/Отличия · впечатления/).waitFor();
  await p.getByText("Сравнить впечатления").click();
  await p.getByText("На полке · local").waitFor();
  await p.getByText("В копии · incoming").waitFor();
  await p
    .locator("dialog")
    .screenshot({ path: "test-results/import-conflict.png" });
  await version.selectOption("incoming");
  await cancel.click();
  assert.deepEqual(await readState(), before);
  await choose(json([changed]));
  await version.selectOption("keep");
  await merge.click();
  await p.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await readState(), before);
  await choose(json([changed]));
  await version.selectOption("incoming");
  await merge.click();
  await box.getByText(/Обновлено: 1/).waitFor();
  const after = await readState();
  assert.equal(after[1], 13);
  assert.ok(after[0].some(([id, note]) => id === "one" && note === "incoming"));
  await choose(json([original, { id: "extra", title: "Extra" }]));
  await version.selectOption("incoming");
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "books" && args[0].id === "extra") {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Test quota", "QuotaExceededError");
      }
      return put.apply(this, args);
    };
  });
  await merge.click();
  await p.locator("dialog").getByRole("alert").waitFor();
  assert.deepEqual(await readState(), after);
  await cancel.click();
  await choose(json([original]));
  await version.selectOption("incoming");
  const other = await p.context().newPage();
  await other.goto(base + "settings");
  await other
    .locator('input[accept=".zip,.json"]')
    .setInputFiles(json([{ id: "other", title: "Other" }]));
  await other.getByText("Объединить", { exact: true }).click();
  await other.getByText(/Добавлено книг: 1\b/).waitFor();
  await other.close();
  const concurrent = await readState();
  await merge.click();
  await box.getByText(/Полка изменилась/).waitFor();
  assert.deepEqual(await readState(), concurrent);
  p.on("dialog", (d) => d.accept());
  await box.getByText("Отменить замену полки").click();
  await box.getByText(/Полка восстановлена/).waitFor();
  assert.deepEqual(await readState(), before);
  console.log(
    "PASS conflict decisions, cancel, quota rollback, stale preview and undo",
  );
  await choose(json([{ id: "one", title: "Replacement" }]));
  await p.getByText("Полностью заменить полку").click();
  await p.getByText("Заменить полку", { exact: true }).click();
  await p.getByText("Отменить замену полки").waitFor();
  await p.reload();
  await p.getByText("Отменить замену полки").click();
  await p.getByText(/Полка восстановлена/).waitFor();
  await p.goto(base + "library");
  const books = p.locator(".book");
  await books.first().waitFor();
  assert.equal(await books.count(), 13);
  for (const i of [0, 5, 12]) {
    await p.mouse.move(0, 0);
    await p.waitForTimeout(420);
    const b = books.nth(i);
    await b.hover();
    await p.waitForTimeout(450);
    assert.ok(
      await b.evaluate(
        (el) =>
          el.classList.contains("revealed") &&
          el.querySelector(".spine").getBoundingClientRect().right <=
            el.querySelector(".cover").getBoundingClientRect().left + 1 &&
          el.querySelector(".cover").getBoundingClientRect().right <=
            el.getBoundingClientRect().right,
      ),
    );
    if (i === 5)
      await p
        .locator(".shelf")
        .first()
        .screenshot({ path: "test-results/shelf-hover.png" });
  }
  await p.mouse.move(0, 0);
  await p.getByText("Изменить порядок").click();
  const first = await books.first().getAttribute("aria-label");
  await books.first().press("Alt+ArrowRight");
  await p.waitForFunction(
    (name) => document.querySelectorAll(".book")[1]?.ariaLabel === name,
    first,
  );
  await p.reload();
  await books.first().waitFor();
  assert.equal(await books.nth(1).getAttribute("aria-label"), first);
  await p.getByRole("searchbox").fill("нет такой книги");
  await p.getByText("Ничего не найдено").waitFor();
  await p.getByText("Сбросить фильтры").click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  await p.getByText("Один ряд", { exact: true }).click();
  await books.last().focus();
  await books.last().press("Tab");
  await p.keyboard.press("Shift+Tab");
  await p.waitForTimeout(500);
  assert.ok(
    await books
      .last()
      .evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
  );
  await p.goto(base + "settings");
  await box.waitFor();
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log(
    "PASS ZIP import, invalid files, duplicate IDs, JSON replacement and undo after reload, shelf interaction and ordering, mobile settings",
  );
} finally {
  await browser.close();
}
