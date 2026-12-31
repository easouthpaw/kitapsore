import { parseBackup } from "./parseBackup";
import type { BackupRequest } from "./backupJob";
import { maxFile } from "./backupLimits";
import { encodeLibrary } from "./backupFormat";
import { snapshot } from "./snapshot";
import { storedBook } from "./book";
import { zipSync } from "fflate";

async function compress(owner: string) {
  const rows = await snapshot(owner);
  if (rows.length > 10000) throw Error("limit");
  const books = rows.map(storedBook);
  const bytes = await encodeLibrary(books);
  const zip = zipSync({ "library.json": bytes });
  if (zip.length > maxFile) throw Error("limit");
  return new Blob([zip], { type: "application/zip" });
}

self.onmessage = async ({ data }: MessageEvent<BackupRequest>) => {
  try {
    const result =
      data.action === "create"
        ? await compress(data.owner)
        : await parseBackup(data.file, data.existing);
    self.postMessage({ result });
  } catch (e) {
    const error =
      e instanceof DOMException &&
      ["NotFoundError", "NotReadableError", "SecurityError"].includes(e.name)
        ? "access"
        : e instanceof Error
          ? e.message
          : "format";
    self.postMessage({
      error: ["access", "limit", "duplicates", "integrity"].includes(error)
        ? error
        : "format",
    });
  }
};
