import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const base =
  process.env.KS_INTEGRATION === "1"
    ? "http://127.0.0.1:4273/"
    : "http://127.0.0.1:5173/";

async function settings() {
  const page = await browser.newPage();
  await page.goto(base + "#settings");
  await page.locator("header").getByText("Рус", { exact: true }).click();
  await page.locator(".library-data").waitFor();
  return page;
}

async function importFile(page, file, expected) {
  await page
    .locator('.library-data input[accept=".zip,.json"]')
    .setInputFiles(file);
  await page.getByText(expected).waitFor();
  await page.getByText("Объединить", { exact: true }).click();
  await page.getByText(/Добавлено книг: 3|Все книги уже на полке/).waitFor();
}

async function rows(page, seedOther = false) {
  return page.evaluate(async (seed) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("KitapSore");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction("books", seed ? "readwrite" : "readonly");
      const books = tx.objectStore("books");
      const read = books.getAll();
      if (seed)
        read.onsuccess = () =>
          books.put({
            ...read.result[0],
            owner: "other",
            reflection: "other-owner-only",
          });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      return read.result;
    } finally {
      db.close();
    }
  }, seedOther);
}

try {
  const source = await settings();
  await importFile(source, "tests/fixtures/library-v1.zip", /Новых книг · 3/);
  const expected = await rows(source, true);
  assert.equal(expected.length, 3);
  assert.equal((await rows(source)).length, 4);
  const pending = source.waitForEvent("download");
  await source.getByRole("button", { name: /Скачать резервную копию/ }).click();
  const download = await pending;
  const buffer = await readFile(await download.path());
  const files = unzipSync(new Uint8Array(buffer));
  assert.deepEqual(Object.keys(files), ["library.json"]);
  assert.deepEqual(JSON.parse(strFromU8(files["library.json"])), {
    version: 1,
    books: JSON.parse(
      JSON.stringify(expected.map(({ owner, ...book }) => book)),
    ),
  });
  const target = await settings();
  assert.deepEqual(await rows(target), []);
  const file = {
    name: download.suggestedFilename(),
    mimeType: "application/zip",
    buffer,
  };
  await importFile(target, file, /Новых книг · 3/);
  await target.reload();
  await target.locator(".library-data").waitFor();
  assert.deepEqual(await rows(target), expected);
  await importFile(target, file, /Совпадают · 3/);
  assert.deepEqual(await rows(target), expected);
  console.log(
    "PASS downloaded ZIP, owner isolation, clean restore, reload and repeat import",
  );
} finally {
  await browser.close();
}
