import { storedBook, schema, type Book } from "./book";
import { db, differences } from "./store";
import { librarySession } from "./librarySession";

type Row = Book & { owner: string };
export type Edit = {
  owner: string;
  before: Row | null;
  after: Row | null;
  live?: boolean;
};
export type EditReply =
  | { status: "ready" }
  | { status: "saved"; shelf?: Book[] }
  | { status: "error"; name: string; message: string };

// Only the edited book is sent to the worker. It can return the verified
// shelf after commit. Rehearsals default to the isolated copy.
export function saveBookChange(edit: Edit, signal: AbortSignal) {
  return new Promise<Book[] | undefined>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(
      new URL("./bookChange.worker.ts", import.meta.url),
      { type: "module" },
    );
    let committing = false;
    function stop() {
      signal.removeEventListener("abort", cancel);
      worker.terminate();
    }
    function fail(reason: unknown) {
      stop();
      reject(reason);
    }
    function cancel() {
      // Once a write has started, wait for the actual transaction outcome.
      if (committing) worker.postMessage("cancel");
      else fail(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = (event) => fail(new Error(event.message));
    worker.onmessageerror = () => fail(new Error("invalid edit response"));
    worker.onmessage = ({ data }: MessageEvent<EditReply>) => {
      if (data.status === "error") {
        const error = Object.assign(new Error(data.message), {
          name: data.name,
        });
        fail(
          data.name === "AbortError" && signal.aborted ? signal.reason : error,
        );
      } else if (data.status === "ready") {
        if (signal.aborted) return fail(signal.reason);
        committing = true;
        worker.postMessage("commit");
      } else {
        stop();
        resolve(signal.aborted ? undefined : data.shelf);
      }
    };
    try {
      worker.postMessage(edit);
    } catch (error) {
      fail(error);
    }
  });
}

export async function changeLibraryBook(
  owner: string,
  before: Book | null,
  after: Book | null,
) {
  const { owner: current, signal } = librarySession();
  const id = before?.id ?? after?.id;
  if (owner !== current || !id || (after && after.id !== id))
    throw Error("invalid edit");
  const next = after && { ...schema.parse(after), owner };
  const saved = await db.transaction("rw", db.tables, async () => {
    signal.throwIfAborted();
    if (db.verno === 4 && (await db.table("manifests").get(owner)))
      return false;
    const row = await db.books.get([owner, id]);
    if (before ? !row || differences(storedBook(row), before).length : row)
      throw Error("stale");
    signal.throwIfAborted();
    if (next) await db.books.put(next);
    else await db.books.delete([owner, id]);
    return true;
  });
  if (!saved)
    return saveBookChange(
      {
        owner,
        before: before && { ...before, owner },
        after: next,
        live: true,
      },
      signal,
    );
}
