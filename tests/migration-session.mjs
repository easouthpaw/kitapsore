import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
const origin =
  process.env.KS_INTEGRATION === "1"
    ? "http://127.0.0.1:5274"
    : "http://127.0.0.1:5173";
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const other = await context.newPage();
  await page.goto(origin + "/#library");
  await other.goto(origin + "/icon.svg");
  await page.locator(".cta, .bar").first().waitFor({ timeout: 12000 });
  await page.evaluate(async () => {
    const { db, schema } = await import("/src/store.ts");
    const book = schema.parse({
      id: "copy",
      title: "Test",
      reflection: "original",
    });
    await db.books.bulkAdd([
      { ...book, owner: "guest" },
      { ...book, owner: "other" },
    ]);
  });
  const prepare = () =>
    page.evaluate(async () => {
      const { prepareMigration } = await import("/src/migrationStore.ts");
      window.pending = await prepareMigration(new AbortController().signal);
    });
  const save = () => page.evaluate(() => window.pending.save());
  const read = () =>
    page.evaluate(async () => {
      const { readCurrentMigration } = await import("/src/migrationStore.ts");
      const result = await readCurrentMigration();
      return result.copies.map((c) => c.reflection);
    });
  const update = (owner, note) =>
    other.evaluate(
      async ([owner, note]) => {
        const { db } = await import("/src/store.ts");
        await db.books.update([owner, "copy"], { reflection: note });
      },
      [owner, note],
    );
  await prepare();
  await update("other", "private");
  await save();
  assert.deepEqual(await read(), ["original"]);
  await update("guest", "candidate");
  await prepare();
  await update("guest", "latest");
  await assert.rejects(save(), /stale/);
  await assert.rejects(read(), /changed field: reflection/);
  assert.equal(
    await page.evaluate(async () => {
      const { readStagedLibrary } = await import("/src/migrationStore.ts");
      return (await readStagedLibrary("guest")).copies[0].reflection;
    }),
    "original",
  );
  await prepare();
  await save();
  assert.deepEqual(await read(), ["latest"]);
  await prepare();
  await other.evaluate(async () => {
    const { db } = await import("/src/store.ts");
    await db.books.delete(["guest", "copy"]);
  });
  await assert.rejects(save(), /stale/);
  await prepare();
  await save();
  assert.deepEqual(await read(), []);
  const cancelled = await page.evaluate(async () => {
    const { setLibraryOwner } = await import("/src/librarySession.ts");
    const { prepareMigration } = await import("/src/migrationStore.ts");
    try {
      await prepareMigration(new AbortController().signal, () => {
        setLibraryOwner("other");
        setLibraryOwner("guest");
      });
      return "unexpected result";
    } catch (error) {
      return error.name;
    }
  });
  assert.equal(cancelled, "AbortError");
  console.log(
    "PASS cross-tab updates, stale staged data, deletion, retry and profile switch during worker progress",
  );
} finally {
  await browser.close();
}
