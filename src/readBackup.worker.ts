import { parseBackup } from "./parseBackup";
import type { ImportDefaults } from "./backupLimits";

self.onmessage = async ({
  data,
}: MessageEvent<{ file: File; existing: ImportDefaults[] }>) => {
  try {
    self.postMessage({ books: await parseBackup(data.file, data.existing) });
  } catch (e) {
    const error = e instanceof Error ? e.message : "format";
    self.postMessage({
      error: ["limit", "duplicates"].includes(error) ? error : "format",
    });
  }
};
