import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { chromium } from "@playwright/test";
import { strict as assert } from "node:assert";
const archived = JSON.parse(
  strFromU8(
    unzipSync(
      readFileSync(new URL("./fixtures/library-v1.zip", import.meta.url)),
    )["library.json"],
  ),
).books;
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  for (const version of [1, 2, 3]) {
    const page = await browser.newPage();
    const origin =
      process.env.KS_INTEGRATION === "1"
        ? "http://127.0.0.1:5274"
        : "http://127.0.0.1:5173";
    await page.goto(origin + "/icon.svg");
    await page.evaluate(
      ({ version, archived }) =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open("KitapSore", version * 10);
          req.onerror = () => reject(req.error);
          req.onupgradeneeded = () => {
            const db = req.result;
            const books = db.createObjectStore("books", {
              keyPath: ["owner", "id"],
            });
            books.createIndex("owner", "owner");
            for (const owner of ["guest", "other"]) {
              for (const b of archived)
                books.add({
                  ...b,
                  owner,
                  title: owner === "guest" ? b.title : "Other library",
                  reflection: b.reflection.replace("guest", owner),
                });
            }
            if (version === 3)
              db.createObjectStore("previous").add(
                [{ ...archived[0], reflection: "before-replace" }],
                "guest",
              );
            if (version >= 2)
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
      { version, archived },
    );
    await page.goto(origin + "/#library");
    await page.locator(".book").first().waitFor({ timeout: 12000 });
    assert.deepEqual(
      await page
        .locator(".book")
        .evaluateAll((books) => books.map((b) => b.ariaLabel)),
      archived.map((b) => b.title),
    );
    const thumbnails = await page.evaluate(async () => {
      const { db } = await import("/src/store.ts");
      const { stageLibrary } = await import("/src/migrationStore.ts");
      const { previewMigration } = await import("/src/migrationJob.ts");
      const images = [];
      const { signal } = new AbortController();
      for (const owner of ["guest", "other"]) {
        const rows = await db.books.where({ owner }).toArray();
        const library = await previewMigration(owner, signal);
        await stageLibrary(rows, library, signal);
        images.push(
          Array.from(
            new Uint8Array(await library.media[0].thumbnail.arrayBuffer()),
          ),
        );
      }
      return images;
    });
    if (version === 3) {
      const interrupted = await page.evaluate(async () => {
        const { db } = await import("/src/store.ts");
        const { stageLibrary, readStagedLibrary } = await import(
          "/src/migrationStore.ts"
        );
        const { splitLibrary, verifyLibrary } = await import(
          "/src/migration.ts"
        );
        const owner = "guest";
        const rows = await db.books.where({ owner }).toArray();
        const next = [
          { ...rows[0], id: "new", author: "Changed", reflection: "new note" },
        ];
        const replacement = splitLibrary(owner, next);
        replacement.media[0].thumbnail = null;
        const results = [];
        for (const mode of ["cancel", "abort"]) {
          const controller = new AbortController();
          const add = IDBObjectStore.prototype.add;
          let aborted = false;
          IDBObjectStore.prototype.add = function (...args) {
            const request = add.apply(this, args);
            if (
              this.name === "copies" &&
              this.transaction.db.name === "KitapSore-MigrationTest"
            ) {
              request.addEventListener(
                "success",
                () => {
                  this.transaction.addEventListener(
                    "abort",
                    () => {
                      aborted = true;
                    },
                    { once: true },
                  );
                  if (mode === "cancel") controller.abort();
                  else this.transaction.abort();
                },
                { capture: true, once: true },
              );
            }
            return request;
          };
          try {
            await stageLibrary(next, replacement, controller.signal);
            results.push("committed");
          } catch (error) {
            if (mode === "cancel" && error.name !== "AbortError") throw error;
          } finally {
            IDBObjectStore.prototype.add = add;
          }
          await verifyLibrary(rows, await readStagedLibrary(owner));
          results.push(aborted);
        }
        const previous = await readStagedLibrary(owner);
        const { signal } = new AbortController();
        await stageLibrary(next, replacement, signal);
        await verifyLibrary(next, await readStagedLibrary(owner));
        await stageLibrary(rows, previous, signal);
        return results;
      });
      assert.deepEqual(interrupted, [true, true]);
    }
    await page.reload();
    const counts = await page.evaluate(async (images) => {
      const { db } = await import("/src/store.ts");
      const { verifyLibrary } = await import("/src/migration.ts");
      const { readStagedLibrary } = await import("/src/migrationStore.ts");
      const results = [];
      for (const owner of ["guest", "other"]) {
        const rows = await db.books.where({ owner }).toArray();
        const library = await readStagedLibrary(owner);
        await verifyLibrary(rows, library);
        const bytes = new Uint8Array(
          await library.media[0].thumbnail.arrayBuffer(),
        );
        const expected = images[results.length];
        if (
          bytes.length !== expected.length ||
          bytes.some((b, i) => b !== expected[i])
        )
          throw Error("changed thumbnail");
        const preview = await createImageBitmap(library.media[0].thumbnail);
        if (preview.width !== 1 || preview.height !== 1)
          throw Error("small image enlarged");
        preview.close();
        results.push([
          library.authors.length,
          library.works.length,
          library.editions.length,
          library.copies.length,
          library.media.length,
        ]);
      }
      return results;
    }, thumbnails);
    assert.deepEqual(counts, [
      [1, 1, 2, 3, 1],
      [1, 1, 2, 3, 1],
    ]);
    const upgraded = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open("KitapSore");
          r.onerror = () => reject(r.error);
          r.onsuccess = () => {
            const db = r.result,
              tx = db.transaction(["books", "backgrounds", "previous"]);
            const books = tx.objectStore("books").getAll(),
              previous = tx.objectStore("previous").get("guest"),
              bg = tx.objectStore("backgrounds").get("other");
            tx.oncomplete = () => {
              resolve({
                rows: books.result.map((b) => [
                  b.owner,
                  b.id,
                  b.reflection,
                  b.publisher,
                  b.cover,
                ]),
                previous: previous.result?.[0].reflection,
                background: bg.result?.kind,
              });
              db.close();
            };
          };
        }),
    );
    assert.deepEqual(
      upgraded.rows,
      ["guest", "other"].flatMap((owner) =>
        archived.map((b) => [
          owner,
          b.id,
          b.reflection.replace("guest", owner),
          b.publisher,
          b.cover,
        ]),
      ),
    );
    if (version === 3) assert.equal(upgraded.previous, "before-replace");
    if (version >= 2) assert.equal(upgraded.background, "books");
    await page.close();
  }
  console.log(
    "PASS IndexedDB v1–3, isolated staging, cancellation, transaction abort and reload for both owners",
  );
} finally {
  await browser.close();
}
