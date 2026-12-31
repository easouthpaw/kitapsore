import Dexie from "dexie";
import { schema, storedBook, type Book } from "./book";
import { verifyLibrary } from "./migration";
import { runMigration, type PreviewLibrary } from "./migrationJob";
import { getSnapshot, putSnapshot, snapshotStores } from "./migrationStore";
import { assertCurrent, differences } from "./store";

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
async function atomicWrite(write: (db: Dexie) => Promise<void>) {
  const db = rehearsalDatabase(4);
  try {
    await db.transaction("rw", db.tables, () => write(db));
  } catch (error) {
    if (
      error instanceof Dexie.AbortError &&
      error.inner?.name === "QuotaExceededError"
    )
      throw error.inner;
    throw error;
  } finally {
    db.close();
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
) {
  signal.throwIfAborted();
  if (!owner || preview.owner !== owner) throw Error("wrong owner");
  const snapshot = structuredClone(preview);
  const db = rehearsalDatabase(4);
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
      });
    };
  } finally {
    db.close();
  }
}

async function readState(owner: string) {
  const db = rehearsalDatabase(4);
  try {
    return await db.transaction("r", db.tables, async () => {
      const source = await sourceRows(db, owner);
      const active = await db.table("manifests").get(owner);
      return {
        source,
        snapshot: active ? await getSnapshot(db, owner) : null,
      };
    });
  } finally {
    db.close();
  }
}

export async function readCutover(owner: string) {
  const { source, snapshot } = await readState(owner);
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

type OwnedBook = Book & { owner: string };

// Rebuild derived IDs and references when an edition loses its first copy.
// Only the rehearsal uses full snapshots for individual book edits.
export async function prepareBookChange(
  owner: string,
  before: OwnedBook | null,
  after: OwnedBook | null,
  signal: AbortSignal,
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
  const { source, snapshot } = await readState(owner);
  signal.throwIfAborted();
  if (!snapshot) throw Error("inactive");
  const current = source.find((row) => row.id === id);
  if (expected ? !current || differences(current, expected).length : current)
    throw Error("stale");
  await verifyLibrary(source, snapshot);
  const rows = source.filter((row) => row.id !== id);
  if (next) rows.push(next);
  const updated = await runMigration({ owner, rows }, signal);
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
      await putSnapshot(db, updated, signal);
    });
  };
}
