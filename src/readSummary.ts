import { createWorker, OEM } from "tesseract.js";

export async function readSummary(image: HTMLCanvasElement, stop: AbortSignal) {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(90000)]);
  signal.throwIfAborted();
  let cancel = () => {};
  let fail = (_error: unknown) => {};
  const interrupted = new Promise<never>((_, reject) => {
    fail = reject;
    cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
  });
  const ready = createWorker(["kaz", "rus", "eng"], OEM.LSTM_ONLY, {
    errorHandler: fail,
  });
  try {
    const worker = await Promise.race([ready, interrupted]);
    signal.throwIfAborted();
    const result = await Promise.race([worker.recognize(image), interrupted]);
    return result.data.text;
  } finally {
    signal.removeEventListener("abort", cancel);
    // Loading language models can finish after the dialog is gone.
    void ready.then((worker) => worker.terminate()).catch(() => {});
  }
}
