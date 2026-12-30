import Dexie, { type Table } from "dexie";
import { z } from "zod";
import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
const text = z.string().max(30000).default("");
const img = z
  .string()
  .regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/)
  .max(5000000)
  .optional();
export const schema = z.object({
  id: z.string().regex(/^[\w-]{1,80}$/),
  title: z.string().trim().min(1).max(500),
  author: text,
  publisher: text,
  series: text,
  language: text,
  genre: text,
  year: text,
  isbn: text,
  translator: text,
  summary: text,
  source: text,
  collection: text,
  pages: z.number().int().min(0).max(1000000).default(0),
  current: z.number().int().min(0).default(0),
  status: z.enum(["unread", "reading", "read", "wish"]).default("unread"),
  cover: img,
  spine: img,
  reflection: text,
  visible: z.boolean().default(false),
  rating: z.number().int().min(0).max(5).default(0),
  quotes: z
    .array(
      z.object({
        body: text,
        page: text,
        note: text,
        visible: z.boolean(),
        date: text,
      }),
    )
    .default([]),
  events: z
    .array(
      z.object({
        date: text,
        page: z.number(),
        status: text,
        cycle: z.number(),
      }),
    )
    .default([]),
  cycle: z.number().int().min(1).default(1),
  passport: text,
  loan: text,
  due: text,
  returns: text,
  added: z.number().default(Date.now),
  order: z.number().default(Date.now),
});
export type Book = z.infer<typeof schema>;
type Row = Book & { owner: string };
export type Background = {
  kind: "reader" | "books" | "steppe" | "custom";
  photo?: Blob;
  position: number;
};
export const db = new Dexie("KitapSore") as Dexie & {
  books: Table<Row, [string, string]>;
  backgrounds: Table<Background, string>;
};
db.version(1).stores({ books: "[owner+id],owner" });
db.version(2).stores({ backgrounds: "" });
export const list = async (owner: string) =>
  (await db.books.where({ owner }).toArray()).map((b) => schema.parse(b));
export async function restore(owner: string, books: Book[], replace = false) {
  await db.transaction("rw", db.books, async () => {
    if (replace) await db.books.where({ owner }).delete();
    const ids = new Set((await list(owner)).map((b) => b.id));
    await db.books.bulkAdd(
      books
        .filter((b) => !ids.has(b.id))
        .map((b) => ({ ...schema.parse(b), owner })),
    );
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
  download(
    "kitapsore-" + Date.now() + ".zip",
    new Uint8Array(
      zipSync({
        "library.json": strToU8(JSON.stringify({ version: 1, books })),
      }),
    ),
    "application/zip",
  );
}
export async function readFile(f: File) {
  if (f.size > 100e6) throw Error();
  let raw = await f.arrayBuffer();
  if (f.name.endsWith(".zip")) {
    let files = 0;
    const data = unzipSync(new Uint8Array(raw), {
      filter: (x) => {
        if (
          ++files !== 1 ||
          x.name !== "library.json" ||
          x.originalSize > 200e6
        )
          throw Error();
        return true;
      },
    });
    const obj = JSON.parse(strFromU8(data["library.json"]));
    if (obj.version !== 1) throw Error();
    const books = z.array(schema).max(10000).parse(obj.books);
    if (new Set(books.map((b) => b.id)).size !== books.length) throw Error();
    return books;
  }
  return z
    .array(schema)
    .max(10000)
    .parse(
      JSON.parse(new TextDecoder().decode(raw)).map((x: any) => ({
        ...x,
        summary: x.summary || x.annotation || "",
        year: String(x.year || ""),
        visible: false,
        quotes: [],
        cover: x.cover || undefined,
        spine: x.spine || undefined,
      })),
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
