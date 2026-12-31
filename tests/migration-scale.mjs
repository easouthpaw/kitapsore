import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/icon.svg`);
  await page.evaluate(async () => {
    const { schema } = await import("/src/book.ts");
    const { runMigration } = await import("/src/migrationJob.ts");
    const {
      rehearsalDatabase,
      prepareCutover,
      prepareBookChange,
      readCutover,
    } = await import("/src/migrationCutover.ts");
    const canvas = document.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "canvas",
    );
    canvas.width = 32;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const photo = (color) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 32, 64);
      return canvas.toDataURL();
    };
    const cover = photo("orange");
    const spine = photo("blue");
    const owner = "guest";
    const signal = new AbortController().signal;
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      ...schema.parse({
        id: "b" + String(i).padStart(4, "0"),
        title: "Title " + Math.floor(i / 2),
        author: "Author " + Math.floor(i / 50),
        publisher: "Press",
        isbn: "9780000000002",
        year: "2026",
        cover: i % 50 === 0 ? cover : undefined,
        spine: i % 50 === 0 ? spine : undefined,
      }),
      owner,
    }));
    const db = rehearsalDatabase(3);
    try {
      await db.table("books").bulkAdd(rows);
    } finally {
      db.close();
    }
    const initial = await runMigration({ owner, rows }, signal);
    await (
      await prepareCutover(owner, initial, signal)
    )();
    const thumbnails = async (library) =>
      Promise.all(
        library.media.map(async (item) => [
          item.id,
          Array.from(new Uint8Array(await item.thumbnail.arrayBuffer())),
        ]),
      );
    const original = new Map(await thumbnails(initial));
    let writes, sent;
    for (const op of ["put", "add", "delete", "clear"]) {
      const method = IDBObjectStore.prototype[op];
      IDBObjectStore.prototype[op] = function (...args) {
        if (this.transaction.db.name === "KitapSore-CutoverTest")
          writes.push(this.name + "." + op);
        return method.apply(this, args);
      };
    }
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      const data = args[0].rows;
      sent.push([
        data.length,
        data.reduce(
          (n, row) => n + Number(!!row.cover) + Number(!!row.spine),
          0,
        ),
      ]);
      return post.apply(this, args);
    };
    window.edit = async (change) => {
      writes = [];
      sent = [];
      const before = rows[0];
      const next = { ...before, ...change };
      if (change.cover) next.cover = photo(change.cover);
      const commit = await prepareBookChange(owner, before, next, signal);
      await commit();
      rows[0] = next;
      const result = await readCutover(owner);
      if (result.version !== 4) throw Error("invalid snapshot");
      const library = result.library;
      if (library.copies[0].reflection !== next.reflection)
        throw Error("lost reflection");
      const changed = (await thumbnails(library))
        .filter(
          ([id, bytes]) =>
            JSON.stringify(original.get(id)) !== JSON.stringify(bytes),
        )
        .map(([id]) => id);
      return {
        writes,
        sent,
        changed,
        counts: [
          library.copies.length,
          library.media.length,
          library.editions.length,
          library.works.length,
          library.authors.length,
        ],
        first: library.copies.slice(0, 2).map((c) => c.editionId),
      };
    };
  });
  const edit = (change) =>
    page.evaluate((change) => window.edit(change), change);
  const baseline = {
    counts: [5000, 200, 2500, 2500, 100],
    first: ["b0000", "b0000"],
  };
  assert.deepEqual(await edit({ reflection: "test" }), {
    ...baseline,
    sent: [[50, 0]],
    writes: ["books.put", "copies.put", "manifests.put"],
    changed: [],
  });
  assert.deepEqual(await edit({ cover: "purple" }), {
    ...baseline,
    sent: [[50, 1]],
    writes: ["books.put", "media.put", "manifests.put"],
    changed: ["b0000:cover"],
  });
  const moved = await edit({ author: "Author 1" });
  assert.deepEqual(moved.sent, [[100, 0]]);
  assert.deepEqual(moved.changed, ["b0000:cover"]);
  assert.deepEqual(moved.first, ["b0000", "b0001"]);
  assert.deepEqual(moved.counts, [5000, 200, 2501, 2501, 100]);
  assert.ok(
    moved.writes.length < 65 &&
      !moved.writes.some((name) => name.startsWith("media.")),
  );
  console.log(
    "PASS 5000 copies, 200 thumbnails, 3 writes per reflection or cover edit, author reassignment",
    moved.writes.length,
  );
} finally {
  await browser.close();
}
