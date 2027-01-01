import type Dexie from "dexie";
import type { Book } from "./book";

export type ShelfReply =
  { books: Book[] } | { repair: true } | { error: string; name: string };

export async function loadShelf(db: Dexie, owner: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new Worker(new URL("./shelf.worker.ts", import.meta.url), {
    type: "module",
  });
  let cancel = () => {};
  try {
    const reply = await new Promise<ShelfReply>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = worker.onmessageerror = () =>
        reject(Error("shelf worker"));
      worker.onmessage = ({ data }) => resolve(data);
      worker.postMessage({ database: db.name, owner });
    });
    signal.throwIfAborted();
    if ("error" in reply)
      throw Object.assign(Error(reply.error), { name: reply.name });
    if ("books" in reply) return reply.books;
    // Re-read before repairing. Only the foreground session may commit.
    const { readProfileShelf } = await import("./migrationCutover");
    return readProfileShelf(db, owner, signal);
  } finally {
    signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}
