import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const origin =
    process.env.KS_INTEGRATION === "1"
      ? "http://127.0.0.1:5274/"
      : "http://127.0.0.1:5173/";
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  context.setDefaultTimeout(12000);
  const page = await context.newPage();
  await page.goto(origin + "icon.svg");
  await page.evaluate(() => {
    localStorage.lang = "ru";
  });
  await page.goto(origin + "#library");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = page.getByRole("spinbutton", { name: /Страница/ });
  const saved = () =>
    page.waitForFunction(
      () => document.querySelector(".detail button")?.disabled === false,
    );
  const events = async () =>
    page.evaluate(async () => {
      const { db } = await import("/src/store.ts");
      const row = await db.books.where("owner").equals("guest").first();
      return row.events.map(({ page, status, cycle }) => [page, status, cycle]);
    });
  async function create(title, pages) {
    await button("Добавить книгу").click();
    await page.getByLabel("Название", { exact: true }).fill(title);
    if (pages) await page.getByLabel("Страниц", { exact: true }).fill(pages);
    await button("Сохранить").click();
    await button(title).click();
  }
  await create("Journal", "250");
  await input.fill("");
  await input.pressSequentially("123");
  assert.deepEqual(await events(), []);
  await input.press("Enter");
  await saved();
  assert.deepEqual(await events(), [[123, "reading", 1]]);
  for (const bad of ["", "123", "-2", "8.7", "300"]) {
    await input.fill(bad);
    await input.press("Tab");
    assert.equal(await input.inputValue(), "123");
  }
  assert.equal((await events()).length, 1);
  await input.fill("110");
  await input.press("Tab");
  await saved();
  await input.fill("250");
  await input.press("Escape");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await events(), [
    [123, "reading", 1],
    [110, "reading", 1],
    [250, "read", 1],
  ]);
  await button("Journal").click();
  await button("Перечитать").click();
  await saved();
  await input.fill("25");
  await button("×").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual((await events()).slice(-2), [
    [0, "reading", 2],
    [25, "reading", 2],
  ]);
  await button("Journal").click();
  await page.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    const original = db.transaction.bind(db);
    db.transaction = function (mode, ...args) {
      if (mode === "rw") {
        db.transaction = original;
        return Promise.reject(new DOMException("full", "QuotaExceededError"));
      }
      return original(mode, ...args);
    };
  });
  const notes = page.getByLabel("Мои впечатления");
  await notes.fill("Retry me");
  await button("Повторить сохранение").click();
  await saved();
  await page.reload();
  assert.equal(await notes.inputValue(), "Retry me");
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel("Мои впечатления").fill("Other tab");
  await other.waitForFunction(
    () => document.querySelector(".detail button")?.disabled === false,
  );
  await notes.fill("Local draft");
  await page.getByText(/Книга изменена в другой вкладке/).waitFor();
  const file = page.waitForEvent("download");
  await button("Скачать черновик").click();
  assert.match(
    await readFile(await (await file).path(), "utf8"),
    /Local draft/,
  );
  page.once("dialog", (d) => d.dismiss());
  await button("×").click();
  assert.equal(await notes.inputValue(), "Local draft");
  await page.reload();
  assert.equal(await notes.inputValue(), "Other tab");
  await button("×").click();
  await create("No total");
  await input.fill("450");
  await input.press("Enter");
  await saved();
  assert.equal(await page.getByLabel("Статус чтения").inputValue(), "reading");
  await page.getByLabel("Статус чтения").selectOption("read");
  await saved();
  await page.reload();
  assert.equal(await input.inputValue(), "450");
  console.log(
    "PASS one event per page edit, corrections, rereading, unknown total, retry and two-tab draft",
  );
} finally {
  await browser.close();
}
