import type { Book } from "./book";
import type { Library } from "./migration";

export type PreviewLibrary = Omit<Library, "media"> & {
  media: (Library["media"][number] & { thumbnail: Blob | null })[];
};
export type MigrationInput = {
  owner: string;
  rows?: (Book & { owner: string })[];
};
export type Progress = { done: number; total: number };
export type Reply =
  { progress: Progress } | { result: PreviewLibrary } | { error: string };

// A new worker owns each read-only run. Termination also cancels synchronous
// conversion work without waiting for the worker's message loop.
export function previewMigration(
  owner: string,
  signal: AbortSignal,
  onProgress?: (progress: Progress) => void,
) {
  return runMigration({ owner }, signal, onProgress);
}

export function runMigration(
  input: MigrationInput,
  signal: AbortSignal,
  onProgress?: (progress: Progress) => void,
) {
  return new Promise<PreviewLibrary>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(
      new URL("./migration.worker.ts", import.meta.url),
      {
        type: "module",
      },
    );
    function stop() {
      signal.removeEventListener("abort", cancel);
      worker.terminate();
    }
    function cancel() {
      stop();
      reject(signal.reason);
    }
    function fail(error: unknown) {
      stop();
      reject(error);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = (event) => fail(new Error(event.message));
    worker.onmessageerror = () => fail(new Error("invalid worker response"));
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ("progress" in data) {
        try {
          onProgress?.(data.progress);
        } catch (error) {
          fail(error);
        }
      } else if ("error" in data) fail(new Error(data.error));
      else {
        stop();
        resolve(data.result);
      }
    };
    try {
      worker.postMessage(input);
    } catch (error) {
      fail(error);
    }
  });
}
