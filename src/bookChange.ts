import type { Book } from "./book";

type Row = Book & { owner: string };
export type Edit = { owner: string; before: Row | null; after: Row | null };
export type EditReply =
  | { status: "ready" | "saved" }
  | { status: "error"; name: string; message: string };

// One worker owns the snapshot and the final transaction. Only the edited
// book crosses the UI boundary. The database is the isolated cutover copy.
export function saveBookChange(edit: Edit, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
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
        resolve();
      }
    };
    try {
      worker.postMessage(edit);
    } catch (error) {
      fail(error);
    }
  });
}
