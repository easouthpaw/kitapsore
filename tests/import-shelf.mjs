const integration=process.env.KS_INTEGRATION==="1"
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: process.env.CI ? "chromium" : "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(7000);
  const base = integration?"http://127.0.0.1:5274/#":"http://127.0.0.1:5173/#";
  await p.goto(base + "settings");
  await p.locator("header").getByText("Рус", { exact: true }).click();
  const box = p.locator(".library-data");
  await box.waitFor();
  assert.equal(await box.locator("input[type=file]").isVisible(), false);
  await box.screenshot({ path: "test-results/backup-actions.png" });
  const choose = async (data) => {
    const [fc] = await Promise.all([
      p.waitForEvent("filechooser"),
      box.getByRole("button", { name: /Импортировать книги/ }).click(),
    ]);
    await fc.setFiles(data);
  };
  const sample = "public/KitapSore-sample.zip";
  const json = (rows) => ({
    name: "books.JSON",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(rows)),
  });
  await choose(sample);
  await p.getByText(/Новых книг · 12/).waitFor();
  await p.getByText("Объединить", { exact: true }).click();
  await box.getByText(/Добавлено книг: 12/).waitFor();
  await choose({
    name: "invalid.zip",
    mimeType: "application/zip",
    buffer: Buffer.from("wrong"),
  });
  await box.getByRole("alert").waitFor();
  await choose(
    json([
      { id: "q", title: "A" },
      { id: "q", title: "B" },
    ]),
  );
  await box.getByText(/повторяются/).waitFor();
  await choose(json([{ id: "one", title: "Replacement" }]));
  await p.getByText("Полностью заменить полку").click();
  p.on("dialog", (d) => d.accept());
  await p.getByText("Заменить полку", { exact: true }).click();
  await p.getByText("Отменить замену полки").waitFor();
  await p.reload();
  await p.getByText("Отменить замену полки").click();
  await p.getByText(/Полка восстановлена/).waitFor();
  await p.goto(base + "library");
  const books = p.locator(".book");
  await books.first().waitFor();
  assert.equal(await books.count(), 12);
  for (const i of [0, 5, 11]) {
    await p.mouse.move(0, 0);
    await p.waitForTimeout(420);
    const b = books.nth(i);
    await b.hover();
    await p.waitForTimeout(450);
    assert.ok(
      await b.evaluate(
        (el) =>
          el.classList.contains("revealed") &&
          el.querySelector(".spine").getBoundingClientRect().right <=
            el.querySelector(".cover").getBoundingClientRect().left + 1 &&
          el.querySelector(".cover").getBoundingClientRect().right <=
            el.getBoundingClientRect().right,
      ),
    );
    if (i === 5)
      await p
        .locator(".shelf")
        .first()
        .screenshot({ path: "test-results/shelf-hover.png" });
  }
  await p.mouse.move(0, 0);
  await p.getByText("Изменить порядок").click();
  const first = await books.first().getAttribute("aria-label");
  await books.first().press("Alt+ArrowRight");
  await p.waitForFunction(
    (name) => document.querySelectorAll(".book")[1]?.ariaLabel === name,
    first,
  );
  await p.reload();
  await books.first().waitFor();
  assert.equal(await books.nth(1).getAttribute("aria-label"), first);
  await p.getByRole("searchbox").fill("нет такой книги");
  await p.getByText("Ничего не найдено").waitFor();
  await p.getByText("Сбросить фильтры").click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  await p.getByText("Один ряд", { exact: true }).click();
  await books.last().focus();
  await books.last().press("Tab");
  await p.keyboard.press("Shift+Tab");
  await p.waitForTimeout(500);
  assert.ok(
    await books
      .last()
      .evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
  );
  await p.goto(base + "settings");
  await box.waitFor();
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log(
    "PASS ZIP import, invalid files, duplicate IDs, JSON replacement and undo after reload, shelf interaction and ordering, mobile settings",
  );
} finally {
  await browser.close();
}
