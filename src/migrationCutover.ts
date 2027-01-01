import Dexie from "dexie";
import { schema, storedBook, type Book } from "./book";
import { restoreVerifiedShelf, verifyLibrary } from "./migration";
import { prepareSnapshotPatch } from "./migrationPatch";
import { runMigration, type PreviewLibrary } from "./migrationJob";
import {
  getSnapshot,
  putSnapshot,
  snapshotStores,
  sections,
  type Manifest,
} from "./migrationStore";
import {
  applyUndo,
  assertCurrent,
  differences,
  planImport,
  type ImportRequest,
} from "./store";

// Rehearse on a disposable copy only. Legacy clients still write books.
export function rehearsalDatabase(version: 3 | 4) {
  const db = new Dexie("KitapSore-CutoverTest");
  db.version(1).stores({ books: "[owner+id],owner" });
  db.version(2).stores({ backgrounds: "" });
  db.version(3).stores({ previous: "" });
  if (version === 4) db.version(4).stores(snapshotStores);
  return db;
}

async function sourceRows(db: Dexie, owner: string) {
  const rows = await db
    .table<Book>("books")
    .where("owner")
    .equals(owner)
    .toArray();
  return rows.map((row) => ({ ...storedBook(row), owner }));
}

// Dexie may report AbortError when Chromium rejects the final commit for quota.
async function atomicWrite<T>(
  write: (db: Dexie) => Promise<T>,
  connection?: Dexie,
) {
  const db = connection ?? rehearsalDatabase(4);
  try {
    return await db.transaction("rw", db.tables, async () => write(db));
  } catch (error) {
    if (
      error instanceof Dexie.AbortError &&
      error.inner?.name === "QuotaExceededError"
    )
      throw error.inner;
    throw error;
  } finally {
    if (!connection) db.close();
  }
}

// During the compatibility window, each note must be visible to both clients.
export async function saveCutoverReflection(
  owner: string,
  id: string,
  expected: string,
  value: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const reflection = schema.shape.reflection.parse(value);
  await atomicWrite(async (db) => {
    const key = [owner, id];
    const legacy = db.table<Book>("books");
    const copies = db.table<PreviewLibrary["copies"][number]>("copies");
    if (!owner || !(await db.table("manifests").get(owner)))
      throw Error("inactive");
    if (
      (await legacy.get(key))?.reflection !== expected ||
      (await copies.get(key))?.reflection !== expected
    )
      throw Error("stale");
    signal.throwIfAborted();
    await legacy.update(key, { reflection });
    await copies.update(key, { reflection });
    signal.throwIfAborted();
  });
}

export async function prepareCutover(
  owner: string,
  preview: PreviewLibrary,
  signal: AbortSignal,
  connection?: Dexie,
) {
  signal.throwIfAborted();
  if (!owner || preview.owner !== owner) throw Error("wrong owner");
  const snapshot = structuredClone(preview);
  const db = connection ?? rehearsalDatabase(4);
  try {
    const source = await sourceRows(db, owner);
    await verifyLibrary(source, snapshot);
    signal.throwIfAborted();
    return async () => {
      signal.throwIfAborted();
      await atomicWrite(async (target) => {
        assertCurrent(await sourceRows(target, owner), source);
        // The manifest doubles as the active version marker.
        await putSnapshot(target, snapshot, signal);
      }, connection);
    };
  } finally {
    if (!connection) db.close();
  }
}

async function readState(
  owner: string,
  includePrevious = false,
  connection?: Dexie,
) {
  const db = connection ?? rehearsalDatabase(4);
  try {
    return await db.transaction("r", db.tables, async () => {
      const source = await sourceRows(db, owner);
      const active = await db.table("manifests").get(owner);
      return {
        source,
        previous: includePrevious
          ? await db.table<Book[]>("previous").get(owner)
          : undefined,
        snapshot: active ? await getSnapshot(db, owner) : null,
      };
    });
  } finally {
    if (!connection) db.close();
  }
}

export async function readCutover(owner: string, connection?: Dexie) {
  const { source, snapshot } = await readState(owner, false, connection);
  if (snapshot) {
    try {
      await verifyLibrary(source, snapshot);
      return { version: 4, library: snapshot } as const;
    } catch {
      // A legacy client may have edited or removed rows after activation.
      return { version: 3, books: source, reason: "invalidated" } as const;
    }
  }
  return { version: 3, books: source, reason: "inactive" } as const;
}

export class RepairRequired extends Error {}

// During rollback support, books remains the complete, authoritative copy.
// Never activate a profile that hasn't already switched to the new schema.
export async function readProfileShelf(
  db: Dexie,
  owner: string,
  signal: AbortSignal,
  mode: "repair" | "readonly" = "repair",
) {
  signal.throwIfAborted();
  const { source, snapshot } = await readState(owner, false, db);
  signal.throwIfAborted();
  if (!snapshot) return source.map(storedBook);
  let books: Book[];
  try {
    books = await restoreVerifiedShelf(source, snapshot);
  } catch {
    signal.throwIfAborted();
    if (mode === "readonly") throw new RepairRequired();
    const rebuilt = await runMigration({ owner, rows: source }, signal);
    books = await restoreVerifiedShelf(source, rebuilt);
    const commit = await prepareCutover(owner, rebuilt, signal, db);
    await commit();
  }
  signal.throwIfAborted();
  assertCurrent(await sourceRows(db, owner), source);
  signal.throwIfAborted();
  return books;
}

type OwnedBook = Book & { owner: string };

// The physical schema is shared. Only the selected profile gets a manifest.
export async function switchProfileStorage(
  db: Dexie,
  owner: string,
  backup: Book[] | null,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (!owner) throw Error("missing owner");
  if (backup) {
    const source = await sourceRows(db, owner);
    assertCurrent(source, backup);
    const snapshot = await runMigration({ owner, rows: source }, signal);
    await verifyLibrary(source, snapshot);
    signal.throwIfAborted();
    if (db.verno === 3) {
      db.close();
      db.version(4).stores(snapshotStores);
      await db.open();
    }
    signal.throwIfAborted();
    if (db.backendDB().version !== 40) throw Error("unsupported schema");
    await atomicWrite(async (target) => {
      if (await target.table("manifests").get(owner)) throw Error("stale");
      assertCurrent(await sourceRows(target, owner), source);
      await putSnapshot(target, snapshot, signal);
    }, db);
    return;
  }
  const { source, snapshot } = await readState(owner, false, db);
  if (!snapshot) throw Error("stale");
  await verifyLibrary(source, snapshot);
  signal.throwIfAborted();
  await atomicWrite(async (target) => {
    if (!(await target.table("manifests").get(owner))) throw Error("stale");
    assertCurrent(await sourceRows(target, owner), source);
    for (const name of sections) {
      signal.throwIfAborted();
      await target.table(name).where("owner").equals(owner).delete();
    }
    await target.table("manifests").delete(owner);
    signal.throwIfAborted();
  }, db);
}

// Repair only the derived tables. A missing source is never an empty replacement.
export async function repairProfileSnapshot(
  db: Dexie,
  owner: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (!owner || db.verno !== 4) throw Error("inactive");
  const source = await sourceRows(db, owner);
  if (!source.length) throw Error("missing source");
  const rebuilt = await runMigration({ owner, rows: source }, signal);
  await verifyLibrary(source, rebuilt);
  signal.throwIfAborted();
  await atomicWrite(async (target) => {
    const marker = await target.table<Manifest>("manifests").get(owner);
    if (!marker || marker.counts.copies > source.length)
      throw Error("missing source");
    assertCurrent(await sourceRows(target, owner), source);
    await putSnapshot(target, rebuilt, signal);
  }, db);
}

// Bulk changes rebuild the whole snapshot before opening the write transaction.
export async function prepareCutoverImport(
  owner: string,
  request: ImportRequest | "undo",
  signal: AbortSignal,
  connection?: Dexie,
) {
  signal.throwIfAborted();
  if (!owner) throw Error("wrong owner");
  const { source, snapshot, previous } = await readState(
    owner,
    request === "undo",
    connection,
  );
  if (!snapshot) throw Error("inactive");
  const current = source.map(storedBook);
  let rows: OwnedBook[];
  let apply: (target: Dexie) => Promise<{ added: number; updated: number }>;
  if (request === "undo") {
    if (!previous?.length) throw Error("no backup");
    const saved = previous.map(storedBook);
    rows = saved.map((book) => ({ ...book, owner }));
    apply = async (target) => {
      await applyUndo(target, owner, saved);
      return { added: 0, updated: 0 };
    };
  } else {
    const plan = planImport(owner, current, request);
    const merged = new Map<string, OwnedBook>();
    if (!request.replace) for (const row of source) merged.set(row.id, row);
    for (const row of plan.writes) merged.set(row.id, row);
    rows = [...merged.values()];
    apply = plan.apply;
  }
  await verifyLibrary(source, snapshot);
  const next = await runMigration({ owner, rows }, signal);
  return async () => {
    signal.throwIfAborted();
    return atomicWrite(async (target) => {
      if (!(await target.table("manifests").get(owner)))
        throw Error("inactive");
      assertCurrent(await sourceRows(target, owner), current);
      signal.throwIfAborted();
      const counts = await apply(target);
      await putSnapshot(target, next, signal);
      signal.throwIfAborted();
      return counts;
    }, connection);
  };
}

// Rebuild derived IDs and references when an edition loses its first copy.
export async function prepareBookChange(
  owner: string,
  before: OwnedBook | null,
  after: OwnedBook | null,
  signal: AbortSignal,
  connection?: Dexie,
) {
  signal.throwIfAborted();
  if (
    !owner ||
    (before && before.owner !== owner) ||
    (after && after.owner !== owner)
  )
    throw Error("wrong owner");
  const id = before?.id ?? after?.id;
  if (!id || (after && after.id !== id)) throw Error("invalid identity");
  const expected = before && storedBook(before);
  const next = after && { ...schema.parse(after), owner };
  const { source, snapshot } = await readState(owner, false, connection);
  signal.throwIfAborted();
  if (!snapshot) throw Error("inactive");
  const current = source.find((row) => row.id === id);
  if (expected ? !current || differences(current, expected).length : current)
    throw Error("stale");
  const shelf = await restoreVerifiedShelf(source, snapshot);
  const applyPatch = await prepareSnapshotPatch(
    source,
    snapshot,
    current,
    next,
    signal,
  );
  signal.throwIfAborted();
  return async () => {
    signal.throwIfAborted();
    await atomicWrite(async (db) => {
      if (!(await db.table("manifests").get(owner))) throw Error("inactive");
      assertCurrent(await sourceRows(db, owner), source);
      signal.throwIfAborted();
      const books = db.table<OwnedBook>("books");
      if (next) await books.put(next);
      else await books.delete([owner, id]);
      await applyPatch(db);
    }, connection);
    // The commit succeeded. A failed refresh must never report a failed save.
    if (!connection || signal.aborted) return;
    try {
      const index = shelf.findIndex((book) => book.id === id);
      if (!next) shelf.splice(index, 1);
      else if (index >= 0) shelf[index] = storedBook(next);
      else {
        shelf.push(storedBook(next));
        shelf.sort((a, b) => indexedDB.cmp(a.id, b.id));
      }
      assertCurrent(await sourceRows(connection, owner), shelf);
      return shelf;
    } catch {
      // Another tab may have written since commit. Request a fresh snapshot.
      return;
    }
  };
}
