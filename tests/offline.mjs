const integration=process.env.KS_INTEGRATION==="1"
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: process.env.CI ? "chromium" : "chrome" });
try {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  await p.goto(integration?"http://127.0.0.1:4273/#library":"http://127.0.0.1:4173/#library");
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.reload();
  await p.locator(".wrap").waitFor();
  await ctx.setOffline(true);
  await p.reload();
  await p.locator(".wrap").waitFor();
  await p.locator(".primary").first().click();
  await p.locator(".fields input").first().fill("Offline book");
  await p.locator("dialog .primary").click();
  await p.locator(".book").waitFor();
  await p.reload();
  await p.locator(".book").waitFor();
  assert.equal(await p.locator(".book").count(), 1);
  console.log("PASS offline load, create and persistence");
  await p.evaluate(() => { location.hash = "settings"; });
  await p.locator("header").getByText("Рус", { exact: true }).click();
  await p.getByRole("button", { name: /Открыть пример/ }).click();
  await p.getByText(/Новых книг · 12/).waitFor();
  await p.getByText("Отмена", { exact: true }).click();
  await p.evaluate(() => { location.hash = "library"; });
  await p.locator(".book").waitFor();
  assert.equal(await p.locator(".book").count(), 1);
  console.log("PASS offline sample preview and cancel");
} finally {
  await browser.close();
}
