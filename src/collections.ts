import { schema, type Book } from "./book";
import { collectionNames } from "./shelfFilters";
import { db } from "./store";
import { librarySession } from "./librarySession";

export type CollectionEdit = {
  original: string | null;
  name: string | null;
  members: ReadonlySet<string>;
};

type Row = Pick<Book, "id" | "collection">;
export function collectionChanges(rows: readonly Row[], edit: CollectionEdit) {
  const { original, members } = edit;
  const name = edit.name?.trim() ?? null;
  if (name !== null && (!name || name.includes(","))) throw Error("name");
  if (name !== null && !members.size) throw Error("empty");
  if (!original && !name) throw Error("name");
  let found = false,
    selected = 0;
  const updates = new Map<string, string>();
  for (const row of rows) {
    const names = collectionNames(row.collection ?? "");
    const index = original === null ? -1 : names.indexOf(original);
    const included = index !== -1;
    if (name && name !== original && names.includes(name))
      throw Error("duplicate");
    const include = !!name && members.has(row.id);
    if (included) found = true;
    if (include) selected++;
    if (!included && !include) continue;
    if (included && include && original === name) continue;
    const next = names.filter((item) => item !== original);
    if (include && name) next.splice(included ? index : next.length, 0, name);
    updates.set(row.id, schema.shape.collection.parse(next.join(", ")));
  }
  if ((original && !found) || (name && members.size !== selected))
    throw Error("stale");
  return updates;
}

export async function saveCollection(
  owner: string,
  books: Book[],
  edit: CollectionEdit,
) {
  const session = librarySession();
  if (owner !== session.owner)
    throw new DOMException("Profile changed", "AbortError");
  const updates = collectionChanges(books, edit);
  if (!updates.size) return;
  const expected = new Map(books.map((book) => [book.id, book.collection]));
  await db.transaction("rw", db.tables, async () => {
    const tables = ["books"];
    if (db.verno === 4 && (await db.table("manifests").get(owner)))
      tables.push("copies");
    for (const name of tables) {
      session.signal.throwIfAborted();
      const table = db.table<Row>(name);
      // Check membership without overwriting other fields changed in another tab.
      let count = 0;
      await table
        .where("owner")
        .equals(owner)
        .each((row) => {
          session.signal.throwIfAborted();
          if (expected.get(row.id) !== (row.collection ?? ""))
            throw Error("stale");
          count++;
        });
      if (count !== expected.size) throw Error("stale");
      for (const [id, collection] of updates) {
        session.signal.throwIfAborted();
        if (!(await table.update([owner, id], { collection })))
          throw Error("stale");
      }
    }
    session.signal.throwIfAborted();
  });
}
