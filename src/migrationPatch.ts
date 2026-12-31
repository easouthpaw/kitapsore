import type Dexie from "dexie";
import type { Book } from "./book";
import { runMigration, type PreviewLibrary } from "./migrationJob";
import { sections, type Manifest } from "./migrationStore";

type Row = Book & { owner: string };
type Section = (typeof sections)[number];
type RecordRow = PreviewLibrary[Section][number];

// IDs come from the first copy within each group. Moving one book can
// change the author, work and edition IDs used by its neighbours.
export async function prepareSnapshotPatch(
  source: Row[],
  snapshot: PreviewLibrary,
  current: Row | undefined,
  next: Row | null,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const { owner } = snapshot;
  const id = current?.id ?? next?.id;
  const names = new Set([current?.author, next?.author]);
  const related = source.filter(
    (row) => row.id === id || (row.author && names.has(row.author)),
  );
  const ids = new Set(related.map((row) => row.id));
  // Partial rebuilding requires all references to stay inside their group.
  for (const author of snapshot.authors) {
    if (ids.has(author.id) !== names.has(author.name))
      throw Error("unexpected author id");
  }
  for (const work of snapshot.works) {
    if (work.authorId !== null && ids.has(work.id) !== ids.has(work.authorId))
      throw Error("unexpected work id");
  }
  for (const edition of snapshot.editions) {
    if (ids.has(edition.id) !== ids.has(edition.workId))
      throw Error("unexpected edition id");
  }
  for (const copy of snapshot.copies) {
    if (ids.has(copy.id) !== ids.has(copy.editionId))
      throw Error("unexpected copy link");
  }
  // Do not send unchanged originals to the thumbnail worker.
  const rows: Row[] = related
    .filter((row) => row.id !== id)
    .map((row) => ({ ...row, cover: undefined, spine: undefined }));
  const changedMedia = new Set<string>();
  const replacement = next && { ...next };
  for (const kind of ["cover", "spine"] as const) {
    if (current?.[kind] !== next?.[kind]) changedMedia.add(id + ":" + kind);
    else if (replacement) replacement[kind] = undefined;
  }
  if (replacement) rows.push(replacement);
  const updated = await runMigration({ owner, rows }, signal);
  const counts = {} as Manifest["counts"];
  const changes: { name: Section; remove: string[]; put: RecordRow[] }[] = [];
  for (const name of sections) {
    const old = new Map<string, RecordRow>();
    for (const row of snapshot[name]) {
      if ((name === "media" ? changedMedia : ids).has(row.id))
        old.set(row.id, row);
    }
    counts[name] = snapshot[name].length - old.size + updated[name].length;
    const put: RecordRow[] = [];
    for (const row of updated[name]) {
      const previous = old.get(row.id);
      old.delete(row.id);
      if (
        !previous ||
        name === "media" ||
        JSON.stringify(previous) !== JSON.stringify(row)
      )
        put.push(row);
    }
    if (old.size || put.length)
      changes.push({ name, remove: [...old.keys()], put });
  }
  return async (db: Dexie) => {
    for (const { name, remove, put } of changes) {
      signal.throwIfAborted();
      const table = db.table<RecordRow>(name);
      if (remove.length)
        await table.bulkDelete(remove.map((key) => [owner, key]));
      if (put.length) await table.bulkPut(put);
    }
    signal.throwIfAborted();
    await db.table<Manifest>("manifests").put({ owner, counts });
    signal.throwIfAborted();
  };
}
