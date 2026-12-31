import { z } from "zod";
import { schema } from "./book";
import { maxFile, type ImportDefaults } from "./backupLimits";
import { readManifest } from "./readManifest";
export async function parseBackup(f: File, existing: ImportDefaults[] = []) {
  if (f.size > maxFile) throw Error("limit");
  const zip = /\.zip$/i.test(f.name);
  let input: unknown;
  if (zip) {
    const obj = JSON.parse(await readManifest(f));
    if (obj.version !== 1) throw Error("version");
    input = obj.books;
  } else {
    const legacy = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer()),
    );
    if (!Array.isArray(legacy) || legacy.length > 10000) throw Error("format");
    const local = new Map(existing.map((b) => [b.id, b]));
    input = legacy.map((x) => ({
      ...x,
      added: x.added === undefined ? local.get(x.id)?.added : x.added,
      order: x.order === undefined ? local.get(x.id)?.order : x.order,
      summary: x.summary || x.annotation || "",
      year: String(x.year || ""),
      visible: false,
      quotes: [],
      cover: x.cover || undefined,
      spine: x.spine || undefined,
    }));
  }
  if (!Array.isArray(input) || input.length > 10000) throw Error("format");
  const books = z.array(schema).max(10000).parse(input);
  if (new Set(books.map((b) => b.id)).size !== books.length)
    throw Error("duplicates");
  if (books.some((b) => b.pages && b.current > b.pages))
    throw Error("progress");
  return books;
}
