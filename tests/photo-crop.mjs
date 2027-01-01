import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(10000);
  const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/icon.svg");
  await page.evaluate(() => {
    localStorage.lang = "ru";
  });
  await page.goto(base + "/#library");
  await page.getByText("Добавить книгу").click();
  await page.getByLabel("Название", { exact: true }).fill("Photo test");
  const sample = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 100;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 160, 100);
    ctx.fillStyle = "blue";
    ctx.fillRect(160, 0, 160, 100);
    return c.toDataURL().split(",")[1];
  });
  const photo = {
    name: "photo.png",
    mimeType: "image/png",
    buffer: Buffer.from(sample, "base64"),
  };
  const file = page.locator('dialog input[type="file"]');
  const crop = page.locator(".photo-crop");
  const button = (name) => crop.getByRole("button", { name, exact: true });
  await file.nth(1).setInputFiles(photo);
  await button("Повернуть на 90°").click();
  await button("Верхний левый угол").press("Shift+ArrowRight");
  await button("Нижний левый угол").press("Shift+ArrowRight");
  await crop.getByText("90 × 320 px").waitFor();
  await button("Предпросмотр").click();
  const result = crop.locator("img");
  await result.waitFor();
  const dimensions = await result.evaluate(async (img) => {
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return [
      c.width,
      c.height,
      ctx.getImageData(40, 30, 1, 1).data[0] > 225,
      ctx.getImageData(40, 290, 1, 1).data[2] > 225,
    ];
  });
  assert.deepEqual(dimensions, [90, 320, true, true]);
  await button("Применить фото").click();
  const spine = page.locator('dialog img[height="110"]');
  const url = await spine.getAttribute("src");
  await file.nth(1).setInputFiles(photo);
  await button("Повернуть на 90°").tap();
  await button("Сбросить").click();
  await crop.getByText("320 × 100 px").waitFor();
  await page.keyboard.press("Escape");
  await crop.waitFor({ state: "hidden" });
  assert.equal(await spine.getAttribute("src"), url);
  await file.first().setInputFiles(photo);
  const handle = await button("Верхний левый угол").boundingBox();
  await page.mouse.move(handle.x + 18, handle.y + 18);
  await page.mouse.down();
  await page.mouse.move(handle.x + 55, handle.y + 33, { steps: 6 });
  await page.mouse.up();
  assert.equal(await crop.getByText("320 × 100 px").count(), 0);
  await button("Предпросмотр").click();
  await button("Применить фото").click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await page.locator(".book").waitFor();
  await page.reload();
  const saved = page.locator(".book .spine img");
  await saved.waitFor();
  assert.equal(await saved.getAttribute("src"), url);
  assert.ok((await page.locator(".book img.cover").count()) > 0);
  console.log(
    "PASS photo rotation, keyboard and pointer crop, cancel and persisted cover and spine",
  );
} finally {
  await browser.close();
}
