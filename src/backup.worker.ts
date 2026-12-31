import { parseBackup } from "./parseBackup";
import type { BackupRequest } from "./backupJob";
import { maxFile, maxManifest } from "./backupLimits";
import { snapshot } from "./snapshot";
import { storedBook } from "./book";
import { zipSync, strToU8 } from "fflate";

async function compress(owner: string) {
  const rows = await snapshot(owner);
  if (rows.length > 10000) throw Error("limit");
  const books = rows.map(storedBook);
  const bytes = strToU8(JSON.stringify({ version: 1, books }));
  if (bytes.length > maxManifest) throw Error("limit");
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
    const error = e instanceof Error ? e.message : "format";
    self.postMessage({
      error: ["limit", "duplicates"].includes(error) ? error : "format",
    });
  }
};
