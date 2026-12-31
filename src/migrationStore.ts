import Dexie from "dexie";
import type { Book } from "./book";
import { verifyLibrary } from "./migration";
import type { PreviewLibrary } from "./migrationJob";

const sections = ["authors", "works", "editions", "copies", "media"] as const;
type Section = (typeof sections)[number];
type Manifest = { owner: string; counts: Record<Section, number> };

// Isolated rehearsal only. No production database handle or configurable target.
function stagingDatabase() {
  const db = new Dexie("KitapSore-MigrationTest");
  db.version(1).stores({
    manifests: "owner",
    ...Object.fromEntries(sections.map((name) => [name, "[owner+id],owner"])),
  });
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
  signal.throwIfAborted();
  const db = stagingDatabase();
  try {
    await db.transaction("rw", db.tables, async () => {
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
    });
  } finally {
    db.close();
  }
}

export async function readStagedLibrary(
  owner: string,
): Promise<PreviewLibrary> {
  const db = stagingDatabase();
  try {
    return await db.transaction("r", db.tables, async () => {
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
    });
  } finally {
    db.close();
  }
}
