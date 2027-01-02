import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 680 },
    reducedMotion: "reduce",
  });
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/icon.svg");
  await page.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    localStorage.lang = "ru";
    await db.books.bulkAdd(
      Array.from({ length: 46 }, (_, i) => ({
        ...schema.parse({
          id: "b" + i,
          title: "Book " + i,
          order: i,
          pages: 490,
          author: i < 42 ? "Әуезов" : "Абай",
          isbn: "978-601-00-0000-0",
          status: i === 45 ? "wish" : "unread",
        }),
        owner: "guest",
      })),
    );
  });
  await page.goto(base + "/#library");
  const buttons = page.locator(".book");
  await buttons.first().waitFor();
  const current = page.getByRole("button", { name: "Book 38", exact: true });
  await current.focus();
  await current.evaluate((button) =>
    button.scrollIntoView({ block: "center" }),
  );
  const y = await page.evaluate(() => scrollY);
  assert.ok(y > 500);
  await current.press("Enter");
  await page.locator("dialog").waitFor();
  await page.goBack();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  const result = await page.evaluate(() => [
    document.activeElement.ariaLabel,
    scrollY,
  ]);

  assert.equal(result[0], "Book 38");
  assert.ok(Math.abs(result[1] - y) < 3);
  await current.press("Enter");
  await page.locator("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(
    await page.evaluate(() => document.activeElement.ariaLabel),
    "Book 38",
  );
  assert.ok(Math.abs((await page.evaluate(() => scrollY)) - y) < 3);
  await current.press("Enter");
  await page.locator(".related-books summary").click();
  assert.match(await page.locator(".related-books summary").innerText(), /41$/);
  await page.locator(".related-books button").first().click();
  await page
    .locator("dialog h2")
    .getByText("Book 0", { exact: true })
    .waitFor();
  await page.goBack();
  await page
    .locator("dialog h2")
    .getByText("Book 38", { exact: true })
    .waitFor();
  await page.goBack();
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(
    await page.evaluate(() => document.activeElement.ariaLabel),
    "Book 38",
  );
  const authors = page.getByRole("button", { name: "Авторы", exact: true });
  await authors.click();
  const list = page.locator(".author-list");
  await list.waitFor();
  assert.equal(await list.locator("button").count(), 2);
  await page.getByLabel("Найти автора").fill("  АБАЙ  ");
  assert.equal(await list.locator("button").count(), 1);
  assert.equal(await list.locator("strong").innerText(), "3");
  await list.locator("button").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(
    await buttons.evaluateAll((items) => items.map((b) => b.ariaLabel)),
    ["Book 42", "Book 43", "Book 44"],
  );
  await page.getByText("Сбросить фильтры").click();
  await page.getByRole("searchbox").fill("9786010000000");
  assert.equal(await buttons.count(), 45);
  console.log(
    "PASS browser back and Escape restore focus and scroll, author catalog and ISBN search",
  );
} finally {
  await browser.close();
}
