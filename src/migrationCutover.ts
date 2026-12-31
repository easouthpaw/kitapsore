import Dexie from "dexie";
import { storedBook, type Book } from "./book";
import { verifyLibrary } from "./migration";
import type { PreviewLibrary } from "./migrationJob";
import { getSnapshot, putSnapshot, snapshotStores } from "./migrationStore";
import { assertCurrent } from "./store";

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
      const target = rehearsalDatabase(4);
      try {
        await target.transaction("rw", target.tables, async () => {
          assertCurrent(await sourceRows(target, owner), source);
          // The manifest doubles as the active version marker.
          await putSnapshot(target, snapshot, signal);
        });
      } finally {
        target.close();
      }
    };
  } finally {
    db.close();
  }
}

export async function readCutover(owner: string) {
  const db = rehearsalDatabase(4);
  try {
    const { source, snapshot } = await db.transaction(
      "r",
      db.tables,
      async () => {
        const source = await sourceRows(db, owner);
        const active = await db.table("manifests").get(owner);
        return {
          source,
          snapshot: active ? await getSnapshot(db, owner) : null,
        };
      },
    );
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
  } finally {
    db.close();
  }
}
