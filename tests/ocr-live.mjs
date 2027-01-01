// Optional live download test. Uses generated text only, with a fresh profile.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const page = await browser.newPage();
  const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/icon.svg");
  await page.evaluate(() => {
    localStorage.lang = "ru";
  });
  await page.goto(base + "/#library");
  await page.getByText("Добавить книгу").click();
  const input = page.locator("dialog form > label > textarea").first();
  await input.fill("Черновик");
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 300;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1000, 300);
    ctx.font = "52px Arial";
    ctx.fillStyle = "black";
    ["Қазақ әдебиеті", "Моя книга", "Book shelf"].forEach((s, i) =>
      ctx.fillText(s, 40, 75 + i * 90),
    );
    return canvas.toDataURL().split(",")[1];
  });
  const upload = () =>
    page.getByLabel("OCR", { exact: true }).setInputFiles({
      name: "sample.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
  await upload();
  const preview = page.getByLabel("Распознанный текст");
  await preview.waitFor({ timeout: 95000 });
  assert.equal(
    (await preview.inputValue()).replace(/\s+/g, " "),
    "Қазақ әдебиеті Моя книга Book shelf",
  );
  assert.equal(await input.inputValue(), "Черновик");
  await preview.fill("Проверенный текст");
  await page.getByText("Заменить аннотацию").click();
  assert.equal(await input.inputValue(), "Проверенный текст");
  await upload();
  await page.getByText("Отменить распознавание").click();
  await page.getByText("Отменить распознавание").waitFor({ state: "hidden" });
  assert.equal(await input.inputValue(), "Проверенный текст");
  console.log("PASS live OCR kaz/rus/eng, corrections and cancellation");
} finally {
  await browser.close();
}
