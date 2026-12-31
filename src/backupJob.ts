import type { Book } from "./book";
import { librarySession } from "./librarySession";
import type { ImportDefaults } from "./backupLimits";

export type BackupRequest =
  | { action: "read"; file: File; existing: ImportDefaults[] }
  | { action: "create"; owner: string };

export function readBackup(
  owner: string,
  file: File,
  books: Book[],
  cancel?: AbortSignal,
) {
  const existing = /\.zip$/i.test(file.name)
    ? []
    : books.map(({ id, added, order }) => ({ id, added, order }));
  return run<Book[]>(owner, { action: "read", file, existing }, cancel);
}

export function createBackup(owner: string, cancel?: AbortSignal) {
  return run<Blob>(owner, { action: "create", owner }, cancel);
}

async function run<T>(
  owner: string,
  request: BackupRequest,
  stop?: AbortSignal,
) {
  const session = librarySession();
  if (session.owner !== owner)
    throw new DOMException("Profile changed", "AbortError");
  const signal = stop
    ? AbortSignal.any([session.signal, stop])
    : session.signal;
  signal.throwIfAborted();
  const worker = new Worker(new URL("./backup.worker.ts", import.meta.url), {
    type: "module",
  });
  let cancel = () => {};
  try {
    return await new Promise<T>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = worker.onmessageerror = () => reject(Error("worker"));
      worker.onmessage = ({ data }) =>
        data.error ? reject(Error(data.error)) : resolve(data.result);
      worker.postMessage(request);
    });
  } finally {
    signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}
