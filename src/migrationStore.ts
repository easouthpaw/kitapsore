import Dexie from "dexie";
import type { Book } from "./book";
import { verifyLibrary } from "./migration";
import {
  previewMigration,
  type PreviewLibrary,
  type Progress,
} from "./migrationJob";
import { librarySession } from "./librarySession";
import { assertCurrent, list } from "./store";

export const sections = [
  "authors",
  "works",
  "editions",
  "copies",
  "media",
] as const;
type Section = (typeof sections)[number];
export type Manifest = { owner: string; counts: Record<Section, number> };

// Isolated rehearsal only. No production database handle or configurable target.
function stagingDatabase() {
  const db = new Dexie("KitapSore-MigrationTest");
  db.version(1).stores(snapshotStores);
  return db;
}

export async function stageLibrary(
  source: readonly (Book & { owner: string })[],
  library: PreviewLibrary,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  // Keep the validated snapshot stable across asynchronous Blob reads.
  const snapshot = structuredClone(library);
  const { owner } = snapshot;
  if (!owner) throw Error("missing owner");
  await verifyLibrary(source, snapshot);
  await writeSnapshot(snapshot, signal);
}

async function writeSnapshot(snapshot: PreviewLibrary, signal: AbortSignal) {
  signal.throwIfAborted();
  const db = stagingDatabase();
  try {
    await db.transaction("rw", db.tables, () =>
      putSnapshot(db, snapshot, signal),
    );
  } finally {
    db.close();
  }
}

// The two databases cannot share a transaction. Only a freshly checked result
// may be used by the active profile, never the raw contents of the staging DB.
export async function prepareMigration(
  cancel: AbortSignal,
  onProgress?: (progress: Progress) => void,
) {
  const session = librarySession();
  const { owner } = session;
  const signal = AbortSignal.any([cancel, session.signal]);
  signal.throwIfAborted();
  const source = (await list(owner)).map((book) => ({ ...book, owner }));
  const snapshot = await previewMigration(owner, signal, onProgress);
  await verifyLibrary(source, snapshot);
  async function checkSource() {
    signal.throwIfAborted();
    const current = await list(owner);
    signal.throwIfAborted();
    assertCurrent(current, source);
  }
  await checkSource();
  return {
    async save() {
      await checkSource();
      await writeSnapshot(snapshot, signal);
      await checkSource();
    },
  };
}

export async function readCurrentMigration() {
  const { owner, signal } = librarySession();
  const snapshot = await readStagedLibrary(owner);
  signal.throwIfAborted();
  const source = (await list(owner)).map((book) => ({ ...book, owner }));
  await verifyLibrary(source, snapshot);
  const current = await list(owner);
  signal.throwIfAborted();
  assertCurrent(current, source);
  return snapshot;
}

export async function readStagedLibrary(
  owner: string,
): Promise<PreviewLibrary> {
  const db = stagingDatabase();
  try {
    return await db.transaction("r", db.tables, () => getSnapshot(db, owner));
  } finally {
    db.close();
  }
}

export const snapshotStores = {
  manifests: "owner",
  ...Object.fromEntries(sections.map((name) => [name, "[owner+id],owner"])),
};

// The caller controls the transaction so a cutover can include the legacy rows.
export async function putSnapshot(
  db: Dexie,
  snapshot: PreviewLibrary,
  signal: AbortSignal,
) {
  const { owner } = snapshot;
  const counts = {} as Manifest["counts"];
  for (const name of sections) {
    signal.throwIfAborted();
    const table = db.table<PreviewLibrary[Section][number]>(name);
    await table.where("owner").equals(owner).delete();
    await table.bulkAdd(snapshot[name]);
    counts[name] = snapshot[name].length;
  }
  signal.throwIfAborted();
  await db.table<Manifest>("manifests").put({ owner, counts });
  signal.throwIfAborted();
}

export async function getSnapshot(
  db: Dexie,
  owner: string,
): Promise<PreviewLibrary> {
  const manifest = await db.table<Manifest>("manifests").get(owner);
  if (!manifest) throw Error("missing snapshot");
  async function read<K extends Section>(name: K) {
    const rows = await db
      .table<PreviewLibrary[K][number]>(name)
      .where("owner")
      .equals(owner)
      .toArray();
    if (rows.length !== manifest?.counts[name])
      throw Error("incomplete snapshot");
    return rows;
  }
  return {
    owner,
    authors: await read("authors"),
    works: await read("works"),
    editions: await read("editions"),
    copies: await read("copies"),
    media: await read("media"),
  };
}
