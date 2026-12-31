import type { Book } from "./book";
import { splitLibrary, verifyLibrary } from "./migration";
import type { MigrationInput, PreviewLibrary, Reply } from "./migrationJob";

function send(reply: Reply) {
  self.postMessage(reply);
}

// Do not initialize Dexie or upgrade a missing/older database during a dry run.
function snapshot(owner: string) {
  return new Promise<(Book & { owner: string })[]>((resolve, reject) => {
    const request = indexedDB.open("KitapSore");
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (db.version !== 30) throw Error("expected KitapSore v3");
        const tx = db.transaction("books", "readonly");
        const rows = tx.objectStore("books").index("owner").getAll(owner);
        tx.oncomplete = () => resolve(rows.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

async function thumbnail(blob: Blob) {
  const image = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 320 / Math.max(image.width, image.height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale)),
    );
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("canvas unavailable");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
  } finally {
    image.close();
  }
}

async function run({ owner, rows: supplied }: MigrationInput) {
  if (!owner || typeof owner !== "string") throw Error("missing owner");
  const rows = supplied ?? (await snapshot(owner));
  const library = splitLibrary(owner, rows);
  await verifyLibrary(rows, library);
  rows.length = 0;
  const media: PreviewLibrary["media"] = [];
  const total = library.media.length;
  send({ progress: { done: 0, total } });
  for (const item of library.media) {
    const preview = await thumbnail(item.blob).catch(() => null);
    media.push({ ...item, thumbnail: preview });
    if (media.length % 10 === 0 || media.length === total)
      send({ progress: { done: media.length, total } });
  }
  send({ result: { ...library, media } });
}

self.onmessage = ({ data }: MessageEvent<MigrationInput>) => {
  run(data).catch((error) =>
    send({
      error: error instanceof Error ? error.message : "migration failed",
    }),
  );
};
