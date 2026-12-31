import Dexie, { type Table } from "dexie";
import { maxFile, maxManifest } from "./backupLimits";
import { zipSync, strToU8 } from "fflate";
import { schema, storedBook, type Book } from "./book";
export { schema, type Book } from "./book";
type Row = Book & { owner: string };
export type Background = {
  kind: "reader" | "books" | "steppe" | "custom";
  photo?: Blob;
  position: number;
};
export const db = new Dexie("KitapSore") as Dexie & {
  books: Table<Row, [string, string]>;
  previous: Table<Book[], string>;
  backgrounds: Table<Background, string>;
};
db.version(1).stores({ books: "[owner+id],owner" });
db.version(2).stores({ backgrounds: "" });
db.version(3).stores({ previous: "" });
export const list = async (owner: string) =>
  (await db.books.where({ owner }).toArray()).map(storedBook);

// Both inputs have passed schema.parse, including the nested arrays.
export function differences(a: Book, b: Book) {
  return (Object.keys(schema.shape) as (keyof Book)[]).filter((key) =>
    Array.isArray(a[key])
      ? JSON.stringify(a[key]) !== JSON.stringify(b[key])
      : a[key] !== b[key],
  );
}
export type Choice = "keep" | "incoming";
export function assertCurrent(current: Book[], expected: readonly Book[]) {
  const byId = new Map(current.map((b) => [b.id, b]));
  if (
    current.length !== expected.length ||
    expected.some((b) => {
      const row = byId.get(b.id);
      return !row || differences(row, b).length;
    })
  )
    throw Error("stale");
  return byId;
}
export async function restore(
  owner: string,
  books: Book[],
  expected: Book[],
  choices: Map<string, Choice>,
  replace = false,
) {
  if (!books.length) throw Error("empty");
  if (new Set(books.map((b) => b.id)).size !== books.length)
    throw Error("duplicates");
  return db.transaction("rw", db.books, db.previous, async () => {
    const current = await list(owner);
    const byId = assertCurrent(current, expected);
    const writes: Row[] = [];
    let updated = 0;
    for (const book of books) {
      const row = schema.parse(book);
      const local = byId.get(row.id);
      if (!replace && local) {
        if (!differences(local, row).length) continue;
        const choice = choices.get(row.id);
        if (choice === "keep") continue;
        if (choice !== "incoming") throw Error("conflict");
        updated++;
      }
      writes.push({ ...row, owner });
    }
    if ((replace || updated) && current.length)
      await db.previous.put(current, owner);
    if (replace) await db.books.where({ owner }).delete();
    await db.books.bulkPut(writes);
    return { added: writes.length - updated, updated };
  });
}
export async function undoImport(owner: string) {
  await db.transaction("rw", db.books, db.previous, async () => {
    const old = await db.previous.get(owner);
    if (!old?.length) throw Error("no backup");
    await db.books.where({ owner }).delete();
    await db.books.bulkAdd(old.map((b) => ({ ...schema.parse(b), owner })));
    await db.previous.delete(owner);
  });
}
export function download(name: string, content: BlobPart, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function backup(books: Book[]) {
  const bytes = strToU8(JSON.stringify({ version: 1, books }));
  if (bytes.length > maxManifest || books.length > 10000) throw Error("limit");
  const zip = new Uint8Array(zipSync({ "library.json": bytes }));
  if (zip.length > maxFile) throw Error("limit");
  download(
    "KitapSore-" + new Date().toISOString().slice(0, 10) + ".zip",
    zip,
    "application/zip",
  );
}
export function progress(b: Book, page: number, status: Book["status"]) {
  const current =
    status === "read" && b.pages
      ? b.pages
      : status === "unread"
        ? 0
        : Math.min(b.pages || 1000000, Math.max(0, Math.floor(page)));
  return {
    ...b,
    current,
    status,
    events: [
      ...b.events,
      { date: new Date().toISOString(), page: current, status, cycle: b.cycle },
    ],
  };
}
export function isbnOk(s: string) {
  const a = s.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{13}$/.test(a))
    return (
      [...a].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0
    );
  return (
    /^\d{9}[\dX]$/.test(a) &&
    [...a].reduce((n, c, i) => n + (c === "X" ? 10 : Number(c)) * (10 - i), 0) %
      11 ===
      0
  );
}
export function snapshot(
  books: Book[],
  progress: boolean,
  notes: boolean,
  photos: boolean,
) {
  return books.map((b) => ({
    title: b.title,
    author: b.author,
    ...(progress
      ? { status: b.status, current: b.current, pages: b.pages }
      : {}),
    ...(notes
      ? {
          review: b.visible ? b.reflection : "",
          quotes: b.quotes.filter((q) => q.visible).map((q) => q.body),
        }
      : {}),
    ...(photos ? { cover: b.cover } : {}),
  }));
}
export function html(books: ReturnType<typeof snapshot>, date = new Date()) {
  const esc = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return (
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';img-src data:;style-src \'unsafe-inline\'"><title>KitapSöre</title><style>body{font:18px/1.6 system-ui;max-width:760px;margin:6% auto;padding:18px}details{border-top:1px solid #ddd;padding:18px}summary{cursor:pointer}img{max-width:180px}p{white-space:pre-wrap}</style><h1>KitapSöre</h1>' +
    date.toLocaleDateString() +
    books
      .map(
        (b) =>
          "<details><summary>" +
          esc(b.title) +
          " · " +
          esc(b.author) +
          "</summary>" +
          (b.cover ? '<img src="' + b.cover + '">' : "") +
          (b.status
            ? "<p>" +
              b.status +
              " " +
              b.current +
              "/" +
              (b.pages || "—") +
              "</p>"
            : "") +
          "<p>" +
          esc(b.review || "") +
          "</p>" +
          (b.quotes || [])
            .map((q) => "<blockquote>" + esc(q) + "</blockquote>")
            .join("") +
          "</details>",
      )
      .join("")
  );
}
