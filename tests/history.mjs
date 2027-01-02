import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const context = await browser.newContext({
    timezoneId: "Asia/Qyzylorda",
    viewport: { width: 390, height: 844 },
  });
  context.setDefaultTimeout(12000);
  const page = await context.newPage();
  const origin =
    "http://127.0.0.1:" +
    (process.env.KS_INTEGRATION === "1" ? 5274 : 5173) +
    "/";
  await page.goto(origin + "icon.svg");
  await page.evaluate(() => {
    localStorage.lang = "ru";
  });
  await page.goto(origin + "#library");
  await page.getByText("Книг пока нет", { exact: true }).waitFor();
  await page.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    const events = [
      ["2026-12-31T18:59:59Z", 20, "reading", 1],
      ["2026-12-31T19:00:00Z", 100, "read", 1],
      ["2027-01-01T18:59:59Z", 5, "reading", 2],
      ["2027-01-01T19:00:00Z", 100, "read", 2],
    ].map(([date, page, status, cycle]) => ({ date, page, status, cycle }));
    await db.books.bulkPut([
      {
        ...schema.parse({
          id: "history",
          title: "Слово",
          author: "Автор",
          status: "wish",
          events,
        }),
        owner: "guest",
      },
      {
        ...schema.parse({
          id: "another",
          title: "Other",
          events: [{ ...events[1], page: 40 }],
        }),
        owner: "guest",
      },
    ]);
  });
  await page.clock.setFixedTime(new Date("2027-01-02T05:00:00Z"));
  await page.reload();
  await page.goto(origin + "#history");
  const history = page.locator(".reading-history");
  const items = history.locator("li button");
  await items.first().waitFor();
  assert.equal(await items.count(), 5);
  assert.equal(
    await history.locator(".metrics b").last().innerText(),
    "3 · 220",
  );
  const goal = page.getByLabel(/Цель на год/);
  await goal.fill("3");
  await page.getByText("Цель достигнута").waitFor();
  await page.reload();
  assert.equal(await goal.inputValue(), "3");
  await history.getByRole("searchbox").fill("Слово");
  await page.getByLabel("С даты").fill("2027-01-01");
  await page.getByLabel("По дату").fill("2027-01-01");
  assert.equal(await items.count(), 2);
  assert.match(await items.first().innerText(), /Чтение 2/);
  await page.getByLabel("Сортировка").selectOption("asc");
  assert.match(await items.first().innerText(), /Чтение 1/);
  await page.getByLabel("Статус события").selectOption("read");
  assert.equal(await items.count(), 1);
  assert.equal(
    await history.locator(".metrics b").last().innerText(),
    "3 · 220",
  );
  await items.first().click();
  await page.locator("dialog h2").getByText("Слово").waitFor();
  await page.keyboard.press("Escape");
  await page.getByLabel("С даты").fill("2027-01-02");
  await history.getByRole("alert").waitFor();
  await page.getByText("Сбросить фильтры").click();
  assert.equal(await items.count(), 5);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.evaluate(() => {
    localStorage.lang = "kk";
  });
  await page.reload();
  await page.getByText("Мақсат орындалды").waitFor();
  assert.equal(await items.count(), 5);
  console.log(
    "PASS local midnight, wish history, date and event filters, goal persistence and both languages",
  );
} finally {
  await browser.close();
}
