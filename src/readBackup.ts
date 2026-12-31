import type { Book } from "./book";
import { librarySession } from "./librarySession";

export async function readBackup(owner: string, file: File, books: Book[]) {
  const session = librarySession();
  if (session.owner !== owner)
    throw new DOMException("Profile changed", "AbortError");
  const { signal } = session;
  const worker = new Worker(
    new URL("./readBackup.worker.ts", import.meta.url),
    { type: "module" },
  );
  let cancel = () => {};
  try {
    return await new Promise<Book[]>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = worker.onmessageerror = () => reject(Error("format"));
      worker.onmessage = ({ data }) =>
        data.error ? reject(Error(data.error)) : resolve(data.books);
      const existing = /\.zip$/i.test(file.name)
        ? []
        : books.map(({ id, added, order }) => ({ id, added, order }));
      worker.postMessage({ file, existing });
    });
  } finally {
    signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}
