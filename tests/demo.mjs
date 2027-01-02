import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { preview } from "vite";

// Exercise the production PWA with an isolated browser profile.
const server = await preview({
  preview: { host: "127.0.0.1", port: 4289, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CI ? "chromium" : "chrome",
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:4289/#settings");
  await page.locator(".library-data").waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await page.locator("header").getByText("Рус", { exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: /Открыть пример/ }).click();
    if (!i) await page.getByText(/Новых книг · 12/).waitFor();
    await page.getByText("Объединить", { exact: true }).click();
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.reload();
    await page.locator(".library-data").waitFor();
  }
  await page.evaluate(() => {
    location.hash = "library";
  });
  await page.locator(".book").first().waitFor();
  await page.getByRole("button", { name: "Показать обложки" }).click();
  await page.reload();
  const covers = page.locator(".grid img.cover");
  await covers.first().waitFor();
  assert.equal(await covers.count(), 12);
  await covers.evaluateAll((images) =>
    Promise.all(images.map((img) => img.decode())),
  );
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.getByRole("button", { name: "Авторы", exact: true }).click();
  await page.locator(".author-list button").first().click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.ok((await page.locator(".book").count()) > 0);
  await page.getByText("Сбросить фильтры").click();
  assert.equal(await covers.count(), 12);
  assert.deepEqual(errors, []);
  console.log(
    "PASS mobile offline demo, duplicate import, covers and author navigation",
  );
} finally {
  await browser?.close();
  await server.close();
}
