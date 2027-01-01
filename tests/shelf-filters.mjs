import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/icon.svg");
  await page.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    localStorage.lang = "ru";
    await db.books.bulkAdd(
      [
        {
          author: "Абай",
          language: "Қазақша",
          status: "read",
          collection: "Поэзия, Классика",
        },
        { author: "Абай", language: "Русский", collection: "Поэзия" },
        { author: "Автор", publisher: "Абай", language: "Русский" },
        {
          author: "Автор",
          language: "Қазақша",
          collection: "Классика",
          status: "read",
        },
        { author: "Другой", status: "wish" },
      ].map((fields, i) => ({
        ...schema.parse({
          id: "a" + i,
          title: "Книга " + i,
          order: i,
          ...fields,
        }),
        owner: "guest",
      })),
    );
  });
  await page.goto(base + "/#library");
  const select = page.getByLabel("Фильтр", { exact: true });
  const choose = async (field, value) => {
    const option = select
      .locator(`option[data-field="${field}"]`)
      .filter({ hasText: new RegExp("^" + value + "$") });
    await select.selectOption(await option.elementHandle());
  };
  const books = page.locator(".book");
  const check = async (...ids) =>
    assert.deepEqual(
      await books.evaluateAll((items) => items.map((b) => b.ariaLabel)),
      ids.map((id) => "Книга " + id),
    );
  await books.first().waitFor();
  await check(0, 1, 2, 3);
  await choose("publisher", "Абай");
  await check(2);
  await page.getByText("Сбросить фильтры").click();
  await choose("author", "Абай");
  await check(0, 1);
  await choose("language", "Қазақша");
  await check(0);
  await choose("author", "Автор");
  await choose("collection", "Классика");
  await choose("status", "Прочитано");
  await check(0, 3);
  assert.equal(await page.getByText("Изменить порядок").count(), 0);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page
    .getByRole("button", { name: "Убрать фильтр · Автор · Абай" })
    .click();
  await check(3);
  await page.getByRole("searchbox").fill("Книга 0");
  await page.getByText("Ничего не найдено").waitFor();
  await page.getByText("Сбросить фильтры").click();
  await check(0, 1, 2, 3);
  await page.getByText("Изменить порядок").waitFor();
  console.log(
    "PASS field-specific filters, alternatives, removal and reset on mobile",
  );
} finally {
  await browser.close();
}
