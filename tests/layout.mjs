const integration = process.env.KS_INTEGRATION === "1";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(5000);
  await page.goto(
    integration
      ? "http://127.0.0.1:5274/#profile"
      : "http://127.0.0.1:5173/#profile",
  );
  const toggle = page.locator(".toggle"),
    side = page.locator("#sidebar"),
    footer = page.locator("footer");
  await side.waitFor();
  await page.evaluate(async () => {
    const sample = document.createElement("span");
    sample.id = "glyphs";
    sample.textContent = "әіңғүұқөһӘІҢҒҮҰҚӨҺ";
    document.body.appendChild(sample);
    await document.fonts.load('500 16px "Onest Variable"', sample.textContent);
    await document.fonts.ready;
  });
  const client = await page.context().newCDPSession(page);
  await client.send("DOM.enable");
  await client.send("CSS.enable");
  const { root } = await client.send("DOM.getDocument");
  const { nodeId } = await client.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: "#glyphs",
  });
  const { fonts } = await client.send("CSS.getPlatformFontsForNode", {
    nodeId,
  });
  console.log(fonts);
  assert.ok(
    fonts.length &&
      fonts.every((f) => f.isCustomFont && f.familyName.includes("Onest")),
  );
  await page.locator("#glyphs").evaluate((el) => el.remove());
  const checkFooter = async () => {
    assert.equal(await footer.count(), 1);
    assert.ok(
      await footer.evaluate((el) =>
        getComputedStyle(el, "::before").backgroundImage.includes(
          "footer.webp",
        ),
      ),
    );
    assert.equal(
      await footer.locator('.footer-main a[href="#library"]').count(),
      1,
    );
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          Math.abs(
            document.querySelector("footer").getBoundingClientRect().bottom +
              scrollY -
              document.documentElement.scrollHeight,
          ) < 2,
      ),
    );
  };
  for (const route of [
    "library",
    "wish",
    "quotes",
    "history",
    "settings",
    "profile",
    "library",
  ]) {
    await side.locator('[href="#' + route + '"]').click();
    await side.locator('[aria-current=page][href="#' + route + '"]').waitFor();
    await checkFooter();
  }
  await page.screenshot({
    path: "test-results/library-layout.png",
    fullPage: true,
  });
  await toggle.click();
  await page.locator('header a[href="#profile"]').click();
  await page.locator(".card").waitFor();
  await page.reload();
  await toggle.waitFor();
  assert.equal(await side.isVisible(), false);
  await toggle.click();
  await page.getByText("Рус", { exact: true }).first().click();
  await footer.getByText("Политика конфиденциальности").click();
  await page.locator("dialog").waitFor();
  await page.keyboard.press("Escape");
  await footer.getByText("Пользовательское соглашение").click();
  await page.keyboard.press("Escape");
  assert.equal(
    await footer.getByLabel("Telegram").getAttribute("href"),
    "https://t.me/easouthpaw",
  );
  assert.equal(
    await footer.getByLabel("Instagram").getAttribute("href"),
    "https://www.instagram.com/easouthpaw/",
  );
  const github = footer.getByLabel("GitHub");
  const email = footer.getByLabel("Email");
  assert.equal(
    await github.getAttribute("href"),
    "https://github.com/easouthpaw",
  );
  assert.equal(await github.getAttribute("target"), "_blank");
  await email.click();
  const dialog = page.locator("dialog");
  const address = "aibolatermekbay@internet.ru";
  assert.equal(await dialog.getByLabel("Email").inputValue(), address);
  assert.equal(
    await dialog.locator("a").getAttribute("href"),
    "mailto:" + address,
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        async writeText(text) {
          window.copied = text;
        },
      },
    }),
  );
  await dialog.getByText("Скопировать адрес").click();
  await dialog.getByText("Адрес скопирован").waitFor();
  assert.equal(await page.evaluate(() => window.copied), address);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await email.click();
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    }),
  );
  await dialog.getByText("Скопировать адрес").click();
  await dialog.getByText("Скопируйте выделенный адрес вручную").waitFor();
  assert.equal(
    await dialog
      .getByLabel("Email")
      .evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    address,
  );
  await page.evaluate(() => {
    delete navigator.clipboard;
  });
  await page.keyboard.press("Escape");
  await side.waitFor({ state: "hidden" });
  await toggle.click();
  await side.locator('[href="#library"]').click();
  await side.locator('[aria-current=page][href="#library"]').waitFor();
  await page.reload();
  await side.waitFor();
  await toggle.click();
  for (const width of [320, 390, 768, 981, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(100);
    await checkFooter();
  }
  await page.locator("header .word").click();
  await page.locator(".hero").waitFor();
  await page.locator(".hero-reader img").evaluate((img) => img.decode());
  await checkFooter();
  assert.equal(await page.locator('img[src="/books.webp"]').count(), 0);
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(100);
    await checkFooter();
    const toggleTheme = footer.locator(".footer-group button");
    for (const theme of ["light", "dark"]) {
      await footer.screenshot({
        path: "test-results/footer-" + width + "-" + theme + ".png",
      });
      await page.locator(".hero").screenshot({
        path: "test-results/hero-" + width + "-" + theme + ".png",
      });
      await toggleTheme.click();
      await page.waitForFunction(
        (dark) => document.documentElement.classList.contains("dark") === dark,
        theme === "light",
      );
    }
  }
  console.log(
    "PASS menu, persistence, all tabs, footer, legal dialogs, contacts, Kazakh glyphs",
  );
} finally {
  await browser.close();
}
