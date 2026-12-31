import { z } from "zod";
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

// Old IndexedDB rows may predate these fields. Never generate a new timestamp on read.
export function storedBook(row: Book) {
  return schema.parse({ ...row, added: row.added ?? 0, order: row.order ?? 0 });
}
