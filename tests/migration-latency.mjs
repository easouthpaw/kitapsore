import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const other = await context.newPage();
  for (const tab of [page, other])
    await tab.goto(`http://127.0.0.1:${port}/icon.svg`);
  const bytes = await page.evaluate(async () => {
    const { schema } = await import("/src/book.ts");
    const { runMigration } = await import("/src/migrationJob.ts");
    const {
      prepareBookChange,
      prepareCutover,
      rehearsalDatabase,
      readCutover,
      readProfileShelf,
    } = await import("/src/migrationCutover.ts");
    const { saveBookChange } = await import("/src/bookChange.ts");
    const { loadShelf } = await import("/src/shelfJob.ts");
    const canvas = document.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "canvas",
    );
    canvas.width = 1024;
    canvas.height = 1536;
    const ctx = canvas.getContext("2d");
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    let seed = 12345;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = seed >>> 24;
      pixels.data[i + 1] = (seed >>> 16) & 255;
      pixels.data[i + 2] = (seed >>> 8) & 255;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const cover = canvas.toDataURL("image/jpeg", 0.85);
    const owner = "guest";
    const signal = new AbortController().signal;
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      ...schema.parse({
        id: "id" + i,
        title: "Book " + i,
        author: "Author " + (i % 100),
        cover: i < 8 ? cover : undefined,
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
    await (await prepareCutover(owner, initial, signal))();
    let before = rows[0];
    window.measure = async (background, read = false) => {
      const after = {
        ...before,
        reflection: background ? "background" : "foreground",
      };
      let longest = 0,
        decodes = 0,
        opens = 0;
      const decode = window.atob,
        open = IDBFactory.prototype.open;
      window.atob = (text) => {
        decodes++;
        return decode(text);
      };
      IDBFactory.prototype.open = function (...args) {
        opens++;
        return open.apply(this, args);
      };
      const start = performance.now();
      let last = start;
      function tick() {
        const now = performance.now();
        longest = Math.max(longest, now - last);
        last = now;
      }
      const timer = setInterval(tick, 10);
      try {
        if (read) {
          const connection = rehearsalDatabase(4);
          try {
            const load = background ? loadShelf : readProfileShelf;
            const shelf = await load(connection, owner, signal);
            if (
              shelf.length !== rows.length ||
              shelf[0].reflection !== before.reflection ||
              shelf.filter((book) => book.cover === cover).length !== 8
            )
              throw Error("incomplete shelf");
          } finally {
            connection.close();
          }
        } else if (background) {
          const shelf = await saveBookChange({ owner, before, after }, signal);
          if (
            shelf?.length !== rows.length ||
            shelf[0].reflection !== after.reflection ||
            shelf.filter((book) => book.cover === cover).length !== 8
          )
            throw Error("incorrect committed shelf");
        } else await (await prepareBookChange(owner, before, after, signal))();
        tick();
        if (!read) before = after;
        return {
          elapsed: Math.round(last - start),
          maxTickGap: Math.round(longest),
          decodes,
          opens,
        };
      } finally {
        clearInterval(timer);
        window.atob = decode;
        IDBFactory.prototype.open = open;
      }
    };
    window.save = (signal) =>
      saveBookChange(
        { owner, before, after: { ...before, reflection: "unexpected" } },
        signal,
      );
    window.read = () => readCutover(owner);
    window.cancelRead = async () => {
      const controller = new AbortController();
      const pending = loadShelf(rehearsalDatabase(4), owner, controller.signal);
      controller.abort();
      return pending.catch((error) => error.name);
    };
    return initial.media.reduce((sum, item) => sum + item.blob.size, 0);
  });
  assert.ok(bytes > 8000000);
  assert.equal(await page.evaluate(() => window.cancelRead()), "AbortError");
  // Alternate the order to expose warm-up effects on the same IndexedDB data.
  const opening = await page.evaluate(() => window.measure(true, true));
  const openingDirect = await page.evaluate(() => window.measure(false, true));
  const direct = await page.evaluate(() => window.measure(false));
  const worker = await page.evaluate(() => window.measure(true));
  const refreshDirect = await page.evaluate(() => window.measure(false, true));
  const refresh = await page.evaluate(() => window.measure(true, true));
  console.log("Shelf timings (ms), 5000 books", {
    opening,
    openingDirect,
    refresh,
    refreshDirect,
  });
  for (const result of [openingDirect, refreshDirect]) {
    assert.equal(result.decodes, 8);
    assert.ok(result.opens > 0);
  }
  for (const result of [opening, refresh]) {
    assert.equal(result.decodes, 0);
    assert.equal(result.opens, 0);
  }
  console.log("Edit timings (ms), 5000 books", { bytes, direct, worker });
  assert.equal(direct.decodes, 8);
  assert.equal(worker.decodes, 0);
  assert.equal(worker.opens, 0);
  assert.deepEqual(
    await page.evaluate(async () => {
      const result = await window.read();
      return [result.version, result.library.copies[0].reflection];
    }),
    [4, "background"],
  );
  assert.equal(
    await page.evaluate(async () => {
      const controller = new AbortController();
      const pending = window.save(controller.signal);
      controller.abort();
      return pending.catch((error) => error.name);
    }),
    "AbortError",
  );
  // Pause the commit message, leaving the real IndexedDB transaction untouched.
  const pause = () =>
    page.evaluate(async () => {
      const send = Worker.prototype.postMessage;
      const controller = new AbortController();
      window.abortEdit = () => controller.abort();
      let ready;
      const paused = new Promise((resolve) => {
        ready = resolve;
      });
      Worker.prototype.postMessage = function (data, ...args) {
        if (data !== "commit") return send.call(this, data, ...args);
        window.resumeEdit = () => send.call(this, data, ...args);
        ready();
      };
      try {
        window.outcome = window.save(controller.signal).then(
          () => "saved",
          (error) => (error.name === "AbortError" ? error.name : error.message),
        );
        await Promise.race([
          paused,
          window.outcome.then((value) => {
            throw Error("unexpected edit outcome: " + value);
          }),
        ]);
      } finally {
        Worker.prototype.postMessage = send;
      }
    });
  await pause();
  assert.equal(
    await page.evaluate(async () => {
      window.abortEdit();
      window.resumeEdit();
      return window.outcome;
    }),
    "AbortError",
  );
  await pause();
  await other.evaluate(async () => {
    const { rehearsalDatabase } = await import("/src/migrationCutover.ts");
    const db = rehearsalDatabase(3);
    try {
      await db
        .table("books")
        .update(["guest", "id4999"], { reflection: "legacy" });
    } finally {
      db.close();
    }
  });
  assert.equal(
    await page.evaluate(() => {
      window.resumeEdit();
      return window.outcome;
    }),
    "stale",
  );
  assert.deepEqual(
    await page.evaluate(async () => {
      const result = await window.read();
      return [
        result.reason,
        ...["id0", "id4999"].map(
          (id) => result.books.find((row) => row.id === id).reflection,
        ),
      ];
    }),
    ["invalidated", "background", "legacy"],
  );
  console.log("PASS worker cancellation and concurrent legacy edit");
} finally {
  await browser.close();
}
