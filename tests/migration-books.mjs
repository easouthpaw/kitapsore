import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const old = await context.newPage();
  for (const tab of [page, old])
    await tab.goto(`http://127.0.0.1:${port}/icon.svg`);
  const [first, second, edited] = await page.evaluate(async () => {
    const { schema } = await import("/src/book.ts");
    const { prepareCutover, prepareBookChange, readCutover } =
      await import("/src/migrationCutover.ts");
    const { runMigration } = await import("/src/migrationJob.ts");
    window.activate = async (rows) => {
      const commit = await prepareCutover(
        "guest",
        await runMigration(
          { owner: "guest", rows },
          new AbortController().signal,
        ),
        new AbortController().signal,
      );
      await commit();
    };
    window.prepare = async (before, after) => {
      window.controller = new AbortController();
      window.commit = await prepareBookChange(
        "guest",
        before,
        after,
        window.controller.signal,
      );
    };
    window.read = () => readCutover("guest");
    const canvas = document.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "canvas",
    );
    canvas.width = 400;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    const photo = (color) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 400, 600);
      return canvas.toDataURL();
    };
    const first = {
      ...schema.parse({
        id: "a",
        title: "Test",
        author: "Writer",
        publisher: "Press",
        year: "2026",
        isbn: "9780000000002",
        cover: photo("red"),
        spine: photo("blue"),
        reflection: "one",
      }),
      owner: "guest",
    };
    const second = {
      ...first,
      id: "b",
      cover: photo("green"),
      reflection: "two",
    };
    const edited = {
      ...first,
      cover: photo("purple"),
      spine: undefined,
      reflection: "edited",
    };
    return [first, second, edited];
  });
  const other = { ...first, owner: "other", reflection: "private" };
  await old.evaluate(async (row) => {
    const { rehearsalDatabase } = await import("/src/migrationCutover.ts");
    window.legacy = async (fn) => {
      const db = rehearsalDatabase(3);
      try {
        return await fn(db.table("books"));
      } finally {
        db.close();
      }
    };
    await window.legacy((books) => books.add(row));
  }, other);
  const legacy = () =>
    old.evaluate(() => window.legacy((books) => books.toArray()));
  const activate = (rows) =>
    page.evaluate((rows) => window.activate(rows), rows);
  const prepare = (before, after) =>
    page.evaluate(([a, b]) => window.prepare(a, b), [before, after]);
  const commit = () => page.evaluate(() => window.commit());
  async function check(rows, editionIds = rows.map(() => rows[0].id)) {
    assert.deepEqual(await legacy(), [...rows, other]);
    const result = await page.evaluate(async () => {
      const { version, library } = await window.read();
      if (version !== 4) return { version };
      const media = [];
      for (const item of library.media) {
        const image = await createImageBitmap(item.thumbnail);
        media.push([item.id, image.width, image.height]);
        image.close();
      }
      return {
        version,
        media,
        authors: library.authors.length,
        works: library.works.length,
        editions: library.editions.map((row) => row.id),
        copies: library.copies.map((row) => [
          row.id,
          row.editionId,
          row.reflection,
        ]),
      };
    });
    assert.deepEqual(result, {
      version: 4,
      authors: Math.min(1, rows.length),
      works: Math.min(1, rows.length),
      editions: [...new Set(editionIds)],
      copies: rows.map((row, i) => [row.id, editionIds[i], row.reflection]),
      media: rows.flatMap((row) =>
        ["cover", "spine"]
          .filter((key) => row[key])
          .map((key) => [row.id + ":" + key, 213, 320]),
      ),
    });
  }
  async function cancelCommit() {
    // Abort after media writes, before committing the updated counts.
    assert.equal(
      await page.evaluate(async () => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === "manifests") window.controller.abort();
          return put.apply(this, args);
        };
        try {
          return await window.commit().catch((error) => error.name);
        } finally {
          IDBObjectStore.prototype.put = put;
        }
      }),
      "AbortError",
    );
  }
  await activate([]);
  await assert.rejects(prepare(null, other), /wrong owner/);
  await prepare(null, first);
  await cancelCommit();
  await check([]);
  await prepare(null, first);
  await commit();
  await check([first]);
  await assert.rejects(prepare(null, first), /stale/);
  await assert.rejects(prepare(first, second), /invalid identity/);
  await prepare(null, second);
  await commit();
  await check([first, second]);
  await prepare(first, edited);
  await cancelCommit();
  await check([first, second]);
  await prepare(first, edited);
  await commit();
  await check([edited, second]);
  const revised = { ...edited, publisher: "Another press", year: "2025" };
  await prepare(edited, revised);
  await commit();
  await check([revised, second], ["a", "b"]);
  await prepare(revised, edited);
  await commit();
  await check([edited, second]);
  await assert.rejects(prepare(first, null), /stale/);
  await prepare(edited, null);
  await old.evaluate(() =>
    window.legacy((books) =>
      books.update(["guest", "b"], { reflection: "old tab" }),
    ),
  );
  await assert.rejects(commit(), /stale/);
  const changed = { ...second, reflection: "old tab" };
  assert.deepEqual(await legacy(), [edited, changed, other]);
  assert.equal(
    await page.evaluate(async () => (await window.read()).reason),
    "invalidated",
  );
  await activate([edited, changed]);
  await prepare(edited, null);
  await commit();
  await check([changed]);
  await prepare(changed, null);
  await cancelCommit();
  await check([changed]);
  await prepare(changed, null);
  await commit();
  await check([]);
  console.log(
    "PASS v3/v4 book edits, thumbnails, cancellation, cross-tab conflict and last-copy cleanup",
  );
} finally {
  await browser.close();
}
