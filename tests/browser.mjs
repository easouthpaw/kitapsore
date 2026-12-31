const integration=process.env.KS_INTEGRATION==="1"
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const base = integration?"http://127.0.0.1:5274/":"http://127.0.0.1:5173/";
const browser = await chromium.launch({ channel: process.env.CI ? "chromium" : "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await p.goto(base + "#profile");
  await p.locator(".card").waitFor();
  const credentials = p.locator(".auth input");
  if (await p.locator(".auth .notice").count())
    assert.equal(await credentials.count(), 0);
  else
    for (const name of ["email", "password"]) {
      const input = p.locator("input[name=" + name + "]");
      await input.click();
      await input.pressSequentially("test");
      assert.equal(await input.inputValue(), "test");
      await input.fill("");
    }
  await p.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [768, 1024],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height });
    for (const theme of ["light", "dark"]) {
      await p.screenshot({
        path: "test-results/profile-" + width + "-" + theme + ".png",
        fullPage: true,
      });
      assert.ok(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
      await p.locator("header nav button").last().click();
    }
  }
  await p.getByText("Рус", { exact: true }).first().click();
  await p.locator(".cta").click();
  await p.getByText("Добавить книгу").click();
  await p.getByLabel("Название").fill("Абай жолы");
  await p.getByLabel("Страниц").fill("320");
  await p.getByText("Сохранить", { exact: true }).click();
  await p.locator(".book").click();
  await p.getByLabel("Мои впечатления").pressSequentially("secret-note");
  await p.locator("dialog .danger:enabled").waitFor();
  await p.reload();
  await p.getByLabel("Мои впечатления").waitFor();
  assert.equal(
    await p.getByLabel("Мои впечатления").inputValue(),
    "secret-note",
  );
  await p.keyboard.press("Escape");
  await p.goto(base + "#profile");
  await p.waitForSelector(".metrics");
  assert.match(await p.locator(".metrics").innerText(), /1/);
  await p.goto(base + "#settings");
  const download = p.waitForEvent("download");
  await p.getByRole("button",{name:/Скачать резервную копию/}).click();
  const file = await download;
  await file.saveAs("test-results/books.zip");
  await p.locator("input[type=file]").setInputFiles("test-results/books.zip");
  await p.getByText("Абай жолы").waitFor();
  await p.getByText("Объединить").click();
  await p.locator("dialog").waitFor({ state: "hidden" });
  await p.goto(base + "#library");
  assert.equal(await p.locator(".book").count(), 1);
  await p.goto(base + "#home");
  await p.screenshot({ path: "test-results/home.png", fullPage: true });
  console.log("PASS 8 screenshots, i18n, add, autosave, reload, metrics");
} finally {
  await browser.close();
}
