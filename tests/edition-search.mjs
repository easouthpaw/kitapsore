import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(9000);
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/icon.svg");
  await page.evaluate(() => {
    localStorage.lang = "ru";
  });
  let google = 0;
  const requests = [];
  const first = {
    key: "/books/OL123M",
    title: "Test title",
    publishers: ["Press A"],
    publish_date: "1999",
    number_of_pages: 350,
    description: "First summary",
    isbn_13: ["9780140328721"],
    covers: [123],
  };
  const second = {
    key: "/books/OL124M",
    title: "Test title",
    publishers: ["Press B"],
    languages: [{ key: "/languages/kaz" }],
    contributors: [{ role: "Translator", name: "Translator B" }],
    isbn_13: ["9780306406157"],
  };
  await page.route("https://www.googleapis.com/books/**", (route) => {
    google++;
    return route.fulfill({ status: 429, json: {} });
  });
  await page.route("https://covers.openlibrary.org/**", (route) =>
    route.fulfill({ path: "public/icon.svg", contentType: "image/svg+xml" }),
  );
  await page.route("https://openlibrary.org/**", (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname);
    if (url.pathname === "/search.json")
      return route.fulfill({
        json: {
          docs: [
            {
              key: "/works/OL12W",
              author_name: ["Writer"],
              editions: {
                docs: [
                  {
                    key: first.key,
                    title: first.title,
                    publisher: first.publishers,
                    isbn: first.isbn_13,
                  },
                ],
              },
            },
          ],
        },
      });
    if (url.pathname === "/works/OL12W/editions.json")
      return route.fulfill({ json: { entries: [first, second] } });
    if (url.pathname === first.key + ".json")
      return route.fulfill({ json: first });
    if (url.pathname === second.key + ".json")
      return route.fulfill({ json: second });
    return route.abort();
  });
  await page.goto(base + "/#library");
  await page.getByText("Добавить книгу").click();
  const dialog = page.locator("dialog");
  const input = (name) => dialog.getByLabel(name, { exact: true });
  await input("Название").fill("Test title");
  const search = dialog.getByRole("button", { name: "Google Books" });
  await search.click();
  await dialog.getByText(/Лимит Google Books/).waitFor();
  await search.click();
  await dialog.getByText("Другие издания").click();
  const results = dialog.locator(".edition-results");
  await results.getByRole("button", { name: /Press B/ }).waitFor();
  assert.equal(google, 1);
  assert.equal(requests.filter((path) => path === "/search.json").length, 1);
  await results.getByRole("button", { name: /Press A/ }).click();
  await dialog.getByText("First summary").waitFor();
  const cover = dialog.locator(".edition-cover img");
  await cover.evaluate((image) => image.decode());
  assert.equal(await cover.getAttribute("referrerpolicy"), "no-referrer");
  assert.ok(
    await dialog.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  );
  assert.equal(await input("Издательство").inputValue(), "");
  await dialog.getByText("Применить издание").click();
  assert.equal(await input("Издательство").inputValue(), "Press A");
  assert.equal(await input("Страниц").inputValue(), "350");
  await input("Автор").fill("Manual author");
  await input("ISBN").fill("");
  await dialog
    .getByRole("button", { name: "Open Library", exact: true })
    .click();
  await dialog.getByText("Другие издания").click();
  await results.getByRole("button", { name: /Press B/ }).click();
  await dialog.getByText(/Manual author/).waitFor();
  await dialog.getByText("Применить издание").click();
  for (const [name, value] of [
    ["Автор", "Manual author"],
    ["Издательство", "Press B"],
    ["Страниц", "0"],
    ["Аннотация", ""],
    ["Год", ""],
    ["Язык", "kaz"],
    ["Переводчик", "Translator B"],
    ["ISBN", "9780306406157"],
  ])
    assert.equal(await input(name).inputValue(), value, name);
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await page.locator(".book").waitFor();
  await page.reload();
  await page.locator(".book").waitFor();
  const saved = await page.evaluate(async () => {
    const { list } = await import("/src/store.ts");
    return (await list("guest"))[0];
  });
  assert.equal(saved.publisher, "Press B");
  assert.match(saved.source, /Open Library \/books\/OL124M/);
  await page.unroute("https://www.googleapis.com/books/**");
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("https://www.googleapis.com/books/**", async (route) => {
    const query = new URL(route.request().url()).searchParams.get("q");
    if (query === "Delayed") await blocked;
    await route
      .fulfill({
        json: {
          items: [
            {
              id: "G42",
              volumeInfo: {
                title: "Chosen edition",
                publisher: "Press C",
                pageCount: 242,
                industryIdentifiers: [
                  { type: "ISBN_13", identifier: "9780140328721" },
                ],
              },
            },
          ],
        },
      })
      .catch(() => {});
  });
  await page.getByText("Добавить книгу").click();
  await input("Название").fill("Delayed");
  const pending = page.waitForRequest("https://www.googleapis.com/books/**");
  await search.click();
  await pending;
  await input("Название").fill("New query");
  release();
  await input("ISBN").fill("0140328726");
  await search.click();
  await results.getByRole("button", { name: /Press C/ }).click();
  await dialog.getByRole("checkbox", { name: /New query/ }).check();
  await dialog.getByText("Применить издание").click();
  assert.equal(await input("Название").inputValue(), "Chosen edition");
  assert.equal(await input("ISBN").inputValue(), "0140328726");
  assert.equal(await input("Страниц").inputValue(), "242");
  assert.equal(requests.filter((path) => path === "/search.json").length, 2);
  console.log(
    "PASS edition choice, quota fallback, cache, manual edits and isolated metadata",
  );
} finally {
  await browser.close();
}
