import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(8000);
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/icon.svg");
  await page.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    localStorage.lang = "ru";
    localStorage.single = "1";
    await db.books.bulkAdd(
      Array.from({ length: 40 }, (_, order) => ({
        ...schema.parse({
          id: "b" + order,
          title: "Book " + order,
          order,
          pages: 460,
        }),
        owner: "guest",
      })),
    );
  });
  await page.goto(base + "/#library");
  const books = page.locator(".book");
  const move = page.getByRole("button", { name: "Изменить порядок" });
  const book = (i) =>
    page.getByRole("button", { name: "Book " + i, exact: true });
  await move.click();
  await books.first().press("Alt+ArrowLeft");
  await books.last().press("Alt+ArrowRight");
  assert.equal(await books.first().getAttribute("aria-label"), "Book 0");
  assert.equal(await books.last().getAttribute("aria-label"), "Book 39");
  await book(0).focus();
  for (let i = 1; i <= 9; i++) {
    await page.keyboard.press("Alt+ArrowRight");
    await page.waitForFunction(
      (index) =>
        document.querySelectorAll(".book")[index]?.ariaLabel === "Book 0" &&
        document.activeElement?.ariaLabel === "Book 0",
      i,
    );
  }
  const visible = (locator) =>
    locator.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const shelf = el.closest(".shelf").getBoundingClientRect();
      return (
        box.left >= shelf.left - 1 &&
        box.right <= shelf.right + 1 &&
        box.top >= 0 &&
        box.bottom <= innerHeight
      );
    });
  assert.ok(await visible(book(0)), "moved book scrolled out of view");
  await book(0).tap();
  await book(39).tap();
  await page.waitForFunction(
    () => document.querySelector(".book:last-child")?.ariaLabel === "Book 0",
  );
  await page.reload();
  await books.last().waitFor();
  assert.equal(await books.last().getAttribute("aria-label"), "Book 0");
  await book(0).focus();
  await book(0).press("Tab");
  await page.keyboard.press("Shift+Tab");
  await page.locator(".book.revealed").waitFor();
  await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.ok(await visible(book(0)), "last cover clipped");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.ok(await visible(book(0)), "focused cover clipped on rotation");
  await page.getByRole("button", { name: "Несколько рядов" }).click();
  await move.click();
  const edge = page.locator(".shelf").first().locator(".book").last();
  const edgeName = await edge.getAttribute("aria-label");
  const neighbor = await page
    .locator(".shelf")
    .nth(1)
    .locator(".book")
    .first()
    .getAttribute("aria-label");
  await edge.press("Alt+ArrowRight");
  await page.waitForFunction((name) => {
    const first = document
      .querySelectorAll(".shelf")[1]
      ?.querySelector(".book");
    return first?.ariaLabel === name && document.activeElement === first;
  }, edgeName);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(
    (name) =>
      Array.from(
        document.querySelector(".shelf").querySelectorAll(".book"),
      ).some((button) => button.ariaLabel === name),
    edgeName,
  );
  assert.equal(
    await page.evaluate(() => document.activeElement.ariaLabel),
    edgeName,
  );
  await page.keyboard.press("Alt+ArrowLeft");
  await page.waitForFunction(
    ([name, next]) =>
      document.activeElement.ariaLabel === name &&
      document.activeElement.nextElementSibling?.ariaLabel === next,
    [edgeName, neighbor],
  );
  console.log(
    "PASS keyboard, touch, reduced motion and rotation across shelf rows",
  );
} finally {
  await browser.close();
}
