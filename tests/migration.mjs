import { chromium } from "@playwright/test";
import { strict as assert } from "node:assert";
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  for (const version of [1, 2]) {
    const page = await browser.newPage();
    const origin =
      process.env.KS_INTEGRATION === "1"
        ? "http://127.0.0.1:5274"
        : "http://127.0.0.1:5173";
    await page.goto(origin + "/icon.svg");
    await page.evaluate(
      (version) =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open("KitapSore", version * 10);
          req.onerror = () => reject(req.error);
          req.onupgradeneeded = () => {
            const db = req.result;
            const books = db.createObjectStore("books", {
              keyPath: ["owner", "id"],
            });
            books.createIndex("owner", "owner");
            for (const owner of ["guest", "other"])
              books.add({
                id: "legacy",
                owner,
                title: "old-" + owner,
                reflection: "private-" + owner,
              });
            if (version === 2)
              db.createObjectStore("backgrounds").add(
                { kind: "books", position: 50 },
                "other",
              );
          };
          req.onsuccess = () => {
            req.result.close();
            resolve();
          };
        }),
      version,
    );
    await page.goto(origin + "/#library");
    await page.locator(".book").first().waitFor({ timeout: 12000 });
    assert.deepEqual(
      await page
        .locator(".book")
        .evaluateAll((books) => books.map((b) => b.ariaLabel)),
      ["old-guest"],
    );
    const upgraded = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open("KitapSore");
          r.onerror = () => reject(r.error);
          r.onsuccess = () => {
            const db = r.result,
              tx = db.transaction(["books", "backgrounds", "previous"]);
            const books = tx.objectStore("books").getAll(),
              bg = tx.objectStore("backgrounds").get("other");
            tx.oncomplete = () => {
              resolve({
                notes: books.result.map((b) => b.reflection).sort(),
                background: bg.result?.kind,
              });
              db.close();
            };
          };
        }),
    );
    assert.deepEqual(upgraded.notes, ["private-guest", "private-other"]);
    if (version === 2) assert.equal(upgraded.background, "books");
    await page.close();
  }
  console.log("PASS IndexedDB migrations from versions 1 and 2");
} finally {
  await browser.close();
}
