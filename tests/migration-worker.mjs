import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/#library`);
  await page.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    const { previewMigration } = await import("/src/migrationJob.ts");
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 800, 1200);
    gradient.addColorStop(0, "navy");
    gradient.addColorStop(1, "gold");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 800, 1200);
    const cover = canvas.toDataURL("image/jpeg", 0.85);
    canvas.width = 60;
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 60, 1200);
    const spine = canvas.toDataURL("image/png");
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      ...schema.parse({
        id: "b" + i,
        title: "Test " + i,
        author: "Author " + (i % 100),
        reflection: "Private " + i,
        cover: i < 100 ? cover : undefined,
        spine:
          i === 0 ? spine : i === 1 ? "data:image/png;base64,AA==" : undefined,
      }),
      owner: "load",
    }));
    await db.books.bulkAdd(rows);
    const controller = new AbortController();
    try {
      await previewMigration("load", controller.signal, ({ done }) => {
        if (done === 10) controller.abort();
      });
      throw Error("cancel ignored");
    } catch (error) {
      if (error.name !== "AbortError") throw error;
    }
    if ((await db.books.where({ owner: "load" }).count()) !== rows.length)
      throw Error("source changed on cancel");
  });

  // Optional CDP sampling measures only V8's worker heap, excluding image buffers.
  const samples = [];
  let timer;
  if (process.env.KS_HEAP === "1") {
    const cdp = await browser.newBrowserCDPSession();
    cdp.on("Target.receivedMessageFromTarget", ({ message }) => {
      const bytes = JSON.parse(message).result?.usedSize;
      if (bytes) samples.push(bytes);
    });
    page.once("worker", async () => {
      const { targetInfos } = await cdp.send("Target.getTargets");
      const target = targetInfos.find(
        (t) => t.type === "worker" && t.url.includes("migration.worker"),
      );
      if (!target) return;
      const { sessionId } = await cdp.send("Target.attachToTarget", {
        targetId: target.targetId,
      });
      let id = 0;
      timer = setInterval(() => {
        cdp
          .send("Target.sendMessageToTarget", {
            sessionId,
            message: JSON.stringify({
              id: ++id,
              method: "Runtime.getHeapUsage",
            }),
          })
          .catch(() => clearInterval(timer));
      }, 25);
    });
  }
  const result = await page.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    const { previewMigration } = await import("/src/migrationJob.ts");
    const { verifyLibrary } = await import("/src/migration.ts");
    const progress = [];
    const start = performance.now();
    const preview = await previewMigration(
      "load",
      new AbortController().signal,
      ({ done }) => progress.push(done),
    );
    const ms = Math.round(performance.now() - start);
    const rows = await db.books.where({ owner: "load" }).toArray();
    const { stageLibrary, readStagedLibrary } = await import(
      "/src/migrationStore.ts"
    );
    await stageLibrary(rows, preview, new AbortController().signal);
    const library = await readStagedLibrary("load");
    await verifyLibrary(rows, library);
    const sizes = [];
    for (const item of library.media.filter((m) => m.copyId === "b0")) {
      const image = await createImageBitmap(item.thumbnail);
      sizes.push([item.kind, image.width, image.height]);
      image.close();
    }
    return {
      ms,
      sizes,
      progress,
      count: library.copies.length,
      missing: library.media.filter((m) => !m.thumbnail).map((m) => m.id),
      originals: library.media.reduce((sum, m) => sum + m.blob.size, 0),
      previews: library.media.reduce(
        (sum, m) => sum + (m.thumbnail?.size ?? 0),
        0,
      ),
    };
  });
  clearInterval(timer);
  assert.equal(result.count, 5000);
  assert.deepEqual(result.sizes, [
    ["cover", 213, 320],
    ["spine", 16, 320],
  ]);
  assert.deepEqual(result.missing, ["b1:spine"]);
  assert.deepEqual(
    result.progress,
    [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 102],
  );
  console.log(
    "PASS cancel, retry, verified originals, thumbnail sizes and decode fallback",
    result,
  );
  if (process.env.KS_HEAP === "1") {
    assert.ok(samples.length);
    console.log(
      browser.version(),
      "worker V8 samples",
      samples.length,
      "max bytes",
      Math.max(...samples),
    );
  }
} finally {
  await browser.close();
}
