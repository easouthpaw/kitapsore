import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => {
    localStorage.lang = "ru";
    window.barcode = () => {
      const odd = [
        "0001101",
        "0011001",
        "0010011",
        "0111101",
        "0100011",
        "0110001",
        "0101111",
        "0111011",
        "0110111",
        "0001011",
      ];
      const invert = (bits) =>
        bits.replace(/[01]/g, (bit) => (bit === "1" ? "0" : "1"));
      // EAN-13 with leading 9 uses LGGLGL for the left half.
      let code = "101";
      for (const [i, d] of [..."780140"].entries()) {
        const pattern = odd[Number(d)];
        code +=
          "LGGLGL"[i] === "L"
            ? pattern
            : [...invert(pattern)].reverse().join("");
      }
      code += "01010";
      for (const d of "328721") code += invert(odd[Number(d)]);
      code += "101";
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 640, 480);
      ctx.fillStyle = "black";
      [...code].forEach((bit, i) => {
        if (bit === "1") ctx.fillRect(80 + i * 5, 100, 5, 280);
      });
      return canvas;
    };
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        if (window.deny) throw new DOMException("denied", "NotAllowedError");
        const canvas = window.barcode();
        const stream = canvas.captureStream(12);
        const track = stream.getVideoTracks()[0];
        window.track = track;
        const timer = setInterval(() => {
          if (track.readyState === "ended") clearInterval(timer);
          else canvas.getContext("2d").fillRect(0, 0, 1, 1);
        }, 100);
        return stream;
      },
    });
  });
  await page.goto(`http://127.0.0.1:${port}/#library`);
  await page.getByText("Добавить книгу").click();
  const camera = page.getByRole("button", { name: "ISBN", exact: true });
  const field = page.getByLabel("ISBN", { exact: true });
  await camera.click();
  await page.waitForFunction(() => window.track?.readyState === "ended");
  assert.equal(await field.inputValue(), "9780140328721");
  await field.fill("");
  await page.evaluate(() => {
    window.deny = true;
  });
  await camera.click();
  await page.getByText(/Камера недоступна/).waitFor();
  assert.equal(await field.inputValue(), "");
  console.log(
    "PASS simulated video, EAN-13 decoding, track shutdown and camera denial",
  );
  const file = page.getByLabel("ISBN из фото");
  const scan = async (blank) => {
    const data = await page.evaluate((blank) => {
      const original = window.barcode();
      const c = document.createElement("canvas");
      c.width = original.height;
      c.height = original.width;
      const ctx = c.getContext("2d");
      ctx.translate(c.width, 0);
      ctx.rotate(Math.PI / 2);
      if (!blank) ctx.drawImage(original, 0, 0);
      return c.toDataURL().split(",")[1];
    }, blank);
    await file.setInputFiles({
      name: "code.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
  };
  await field.fill("0140328726");
  await scan(true);
  await page.getByText(/Штрихкод книги не найден/).waitFor();
  assert.equal(await field.inputValue(), "0140328726");
  await scan(false);
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll("input")).some(
      (input) => input.value === "9780140328721",
    ),
  );
  assert.equal(await field.inputValue(), "9780140328721");
  console.log("PASS gallery barcode rotation and manual fallback");
} finally {
  await browser.close();
}
