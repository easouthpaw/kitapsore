import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const port = process.env.KS_INTEGRATION === "1" ? 5274 : 5173;
  for (const version of [3, 4]) {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/icon.svg`);
    const result = await page.evaluate(async (version) => {
      const { db, schema, saveOrder, clearOwner, list } = await import(
        "/src/store.ts"
      );
      const { putSnapshot, snapshotStores } = await import(
        "/src/migrationStore.ts"
      );
      const { previewMigration } = await import("/src/migrationJob.ts");
      const { setLibraryOwner } = await import("/src/librarySession.ts");
      const { createBackup, readBackup } = await import("/src/backupJob.ts");
      const owners = ["reader", "other"];
      for (const owner of owners) {
        const books = ["a", "b"].map((id) =>
          schema.parse({
            id,
            title: owner + id,
            author: owner,
            order: 7,
            cover:
              "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          }),
        );
        await db.books.bulkAdd(books.map((book) => ({ ...book, owner })));
        await db.previous.put(books, owner);
        await db.backgrounds.put({ kind: "books", position: 50 }, owner);
      }
      if (version === 4) {
        db.close();
        db.version(4).stores(snapshotStores);
        await db.open();
        const signal = new AbortController().signal;
        for (const owner of owners) {
          const data = await previewMigration(owner, signal);
          await db.transaction("rw", db.tables, () =>
            putSnapshot(db, data, signal),
          );
        }
      }
      const owner = owners[0];
      setLibraryOwner(owner);
      const { saveCollection } = await import("/src/collections.ts");
      const initial = await list(owner);
      const editCollection = {
        original: null,
        name: "Shelf",
        members: new Set(["a", "b"]),
      };
      await saveCollection(owner, initial, editCollection);
      const both = await list(owner);
      if (
        both.some((book) => book.collection !== "Shelf") ||
        (await list(owners[1])).some((book) => book.collection)
      )
        throw Error("incorrect collection owner");
      const conflictName = await saveCollection(
        owner,
        initial,
        editCollection,
      ).catch((error) => error.message);
      if (conflictName !== "stale")
        throw Error("concurrent collection edit accepted");
      if (version === 4) {
        const copies = db.table("copies");
        await copies.update([owner, "b"], { collection: "other" });
        const result = await saveCollection(owner, both, {
          original: "Shelf",
          name: null,
          members: new Set(),
        }).catch((error) => error.message);
        if (
          result !== "stale" ||
          (await list(owner)).some((b) => b.collection !== "Shelf")
        )
          throw Error("partial collection deletion");
        await copies.update([owner, "b"], { collection: "Shelf" });
      }
      await saveCollection(owner, both, {
        original: "Shelf",
        name: null,
        members: new Set(),
      });
      if (JSON.stringify(await list(owner)) !== JSON.stringify(initial))
        throw Error("collection changed books");
      const { changeLibraryBook } = await import("/src/bookChange.ts");
      const { getSnapshot } = await import("/src/migrationStore.ts");
      const { verifyLibrary } = await import("/src/migration.ts");
      const added = schema.parse({ id: "aa", title: "New book" });
      const edited = { ...added, title: "Edited book", reflection: "saved" };
      async function checkBook(expected) {
        const rows = await db.books.where({ owner }).toArray();
        const row = rows.find((b) => b.id === added.id);
        if (
          row?.title !== expected?.title ||
          row?.reflection !== expected?.reflection
        )
          throw Error("incorrect book");
        if (version === 4)
          await verifyLibrary(rows, await getSnapshot(db, owner));
      }
      async function change(before, after) {
        const shelf = await changeLibraryBook(owner, before, after);
        if (version === 3) {
          if (shelf !== undefined) throw Error("unexpected v3 snapshot");
        } else if (
          JSON.stringify(shelf) !== JSON.stringify(await list(owner))
        ) {
          throw Error("committed shelf mismatch");
        }
      }
      await change(null, added);
      await checkBook(added);
      await change(added, edited);
      const conflict = await changeLibraryBook(owner, added, null).catch(
        (e) => e.message,
      );
      if (conflict !== "stale") throw Error("stale deletion accepted");
      await checkBook(edited);
      await change(edited, null);
      await checkBook(null);
      if (version === 4) {
        const { prepareBookChange, readProfileShelf } = await import(
          "/src/migrationCutover.ts"
        );
        const signal = new AbortController().signal;
        const [first, second] = await list(owner);
        const write = await prepareBookChange(
          owner,
          { ...first, owner },
          { ...first, owner, reflection: "committed" },
          signal,
          db,
        );
        // Simulate a legacy write after commit but before returning to React.
        const transaction = db.transaction;
        db.transaction = async function (...args) {
          const result = await transaction.apply(this, args);
          await db.books.update([owner, second.id], { reflection: "legacy" });
          return result;
        };
        try {
          if ((await write()) !== undefined)
            throw Error("stale shelf returned");
        } finally {
          db.transaction = transaction;
        }
        const recovered = await readProfileShelf(db, owner, signal);
        if (
          recovered[0].reflection !== "committed" ||
          recovered[1].reflection !== "legacy"
        )
          throw Error("concurrent write lost");
      }
      const { changeLibrary } = await import("/src/libraryImport.ts");
      const expected = await list(owner);
      const request = {
        expected,
        replace: false,
        books: [added, { ...expected[0], reflection: "incoming" }],
        choices: new Map([[expected[0].id, "incoming"]]),
      };
      const merged = await changeLibrary(owner, request);
      if (merged.added !== 1 || merged.updated !== 1)
        throw Error("merge counts");
      await checkBook(added);
      if (
        (await changeLibrary(owner, request).catch((e) => e.message)) !==
        "stale"
      )
        throw Error("stale import accepted");
      await changeLibrary(owner, "undo");
      await checkBook(null);
      const replaced = await changeLibrary(owner, {
        ...request,
        books: [edited],
        replace: true,
      });
      if (replaced.added !== 1 || (await list(owner)).length !== 1)
        throw Error("replace");
      await checkBook(edited);
      await changeLibrary(owner, "undo");
      await checkBook(null);
      if (
        JSON.stringify(await list(owner)) !== JSON.stringify(expected) ||
        (await db.previous.get(owner))
      )
        throw Error("undo failed");
      await db.previous.put(expected, owner);
      const rows = (await list(owner)).reverse();
      await saveOrder(db, owner, rows, [7, 7]);
      const stale = await saveOrder(db, owner, rows, [7, 7]).catch(
        (e) => e.message,
      );
      const file = new File([await createBackup(owner)], "books.zip");
      const restored = await readBackup(owner, file, []);
      const copies =
        version === 4
          ? await db.table("copies").where({ owner }).toArray()
          : [];
      async function counts(owner) {
        return Promise.all(
          db.tables.map((table) =>
            ["previous", "backgrounds", "manifests"].includes(table.name)
              ? table.where(":id").equals(owner).count()
              : table.where({ owner }).count(),
          ),
        );
      }
      const before = await counts(owner);
      const aborted = await db
        .transaction("rw", db.tables, async () => {
          await clearOwner(db, owner);
          throw Error("interrupted");
        })
        .catch((e) => e.message);
      const rollback = await counts(owner);
      await clearOwner(db, owner);
      return {
        before,
        aborted,
        rollback,
        stale,
        after: await counts(owner),
        other: await counts("other"),
        backup: restored.map((b) => [b.title, b.order]),
        order: copies.map((b) => b.order),
        otherOrder: (await list("other")).map((b) => b.order),
      };
    }, version);
    assert.equal(result.stale, "stale");
    assert.deepEqual(result.backup, [
      ["readera", 1],
      ["readerb", 0],
    ]);
    assert.deepEqual(result.order, version === 4 ? [1, 0] : []);
    assert.deepEqual(result.otherOrder, [7, 7]);
    assert.equal(result.aborted, "interrupted");
    assert.ok(result.before.every((n) => n > 0));
    assert.deepEqual(result.rollback, result.before);
    assert.deepEqual(result.other, result.before);
    assert.ok(result.after.every((n) => n === 0));
    await page.close();
  }
  console.log("PASS v3/v4 shelf order, ZIP worker and atomic owner cleanup");
} finally {
  await browser.close();
}
