import { librarySession } from "./librarySession";
import { applyUndo, db, list, planImport, type ImportRequest } from "./store";

export async function changeLibrary(
  owner: string,
  request: ImportRequest | "undo",
) {
  const session = librarySession();
  if (session.owner !== owner)
    throw new DOMException("Profile changed", "AbortError");
  const { signal } = session;
  // Check the marker in the same transaction as any legacy-only writes.
  const result = await db.transaction("rw", db.tables, async () => {
    signal.throwIfAborted();
    if (db.verno === 4 && (await db.table("manifests").get(owner))) return null;
    if (request === "undo") {
      await applyUndo(db, owner);
      signal.throwIfAborted();
      return { added: 0, updated: 0 };
    }
    const plan = planImport(owner, await list(owner), request);
    const counts = await plan.apply(db);
    signal.throwIfAborted();
    return counts;
  });
  if (result) return result;
  const { prepareCutoverImport } = await import("./migrationCutover");
  const commit = await prepareCutoverImport(owner, request, signal, db);
  return commit();
}
