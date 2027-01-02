import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12000);
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/icon.svg");
  await page.evaluate(() => {
    localStorage.lang = "ru";
  });
  await page.goto(base + "/#library");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const edit = button("Изменить");
  await button("Добавить книгу").click();
  await page.getByLabel("Название", { exact: true }).fill("Copy test");
  await page.getByLabel("Страниц", { exact: true }).fill("110");
  await page.locator(".copy-editor summary").click();
  const facts = {
    "Дата покупки": "2026-12-23",
    "Место покупки": "Книжный",
    Стоимость: "2350,50",
    Валюта: "KZT",
    Переплёт: "Твёрдый",
    Габариты: "12 × 16 см",
    "Состояние экземпляра": "Новое",
    "Кто подарил": "Друг",
    Автограф: "С благодарностью",
    "Личные заметки": "Личная запись",
  };
  for (const [name, value] of Object.entries(facts))
    await page.getByLabel(name, { exact: true }).fill(value);
  await button("Сохранить").click();
  const book = button("Copy test");
  await book.click();
  const panel = page.locator(".copy-details");
  await panel.waitFor();
  assert.equal(await panel.getAttribute("open"), null);
  const status = page.getByLabel("Статус чтения");
  await status.selectOption("read");
  await page.waitForFunction(
    () => !document.querySelector(".detail button")?.disabled,
  );
  await button("Перечитать").click();
  await page.waitForFunction(
    () => !document.querySelector(".detail button")?.disabled,
  );
  await page.reload();
  await page.locator(".reading-log summary").click();
  const events = await page.locator(".reading-log li").allInnerTexts();
  assert.equal(events.length, 2);
  assert.match(events[0], /Чтение 2/);
  assert.match(events[1], /Страница 110/);
  await panel.locator("summary").click();
  const text = await panel.innerText();
  for (const value of Object.values(facts))
    assert.ok(text.includes(value), value);
  assert.ok(
    await page
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await edit.click();
  await page.locator(".copy-editor summary").click();
  await page.getByLabel("Кто подарил").fill("");
  await button("Сохранить").click();
  await panel.waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Удалить").click();
  await button("Отменить удаление").click();
  await book.waitFor();
  await page.reload();
  await book.click();
  await panel.locator("summary").click();
  assert.ok(!(await panel.innerText()).includes("Друг"));
  assert.ok((await panel.innerText()).includes("Личная запись"));
  assert.equal(await page.locator(".reading-log li").count(), 2);
  console.log(
    "PASS copy fields, rereading history, edit, delete and undo after reload",
  );
} finally {
  await browser.close();
}
