import { z } from "zod";
import type { Book } from "./book";
import { maxManifest } from "./backupLimits";

const manifestSchema = z
  .object({
    scope: z.literal("books"),
    count: z.number().int().min(0).max(10000),
    bytes: z.number().int().min(2).max(maxManifest),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

// The digest covers UTF-8 JSON.stringify(books), in stored property order.
async function describe(books: unknown[]) {
  if (books.length > 10000) throw Error("limit");
  const payload = new TextEncoder().encode(JSON.stringify(books));
  if (payload.length > maxManifest) throw Error("limit");
  const digest = await crypto.subtle.digest("SHA-256", payload);
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return { scope: "books", count: books.length, bytes: payload.length, sha256 };
}

export async function encodeLibrary(books: Book[]) {
  const manifest = await describe(books);
  const bytes = new TextEncoder().encode(
    JSON.stringify({ version: 2, manifest, books }),
  );
  if (bytes.length > maxManifest) throw Error("limit");
  return bytes;
}

export async function decodeLibrary(text: string) {
  const data = JSON.parse(text);
  if (data?.version === 1 && !("manifest" in data)) return data.books;
  if (data?.version !== 2) throw Error("version");
  const parsed = manifestSchema.safeParse(data.manifest);
  if (
    !parsed.success ||
    !Array.isArray(data.books) ||
    parsed.data.count !== data.books.length
  )
    throw Error("integrity");
  const actual = await describe(data.books);
  if (
    parsed.data.bytes !== actual.bytes ||
    parsed.data.sha256 !== actual.sha256
  )
    throw Error("integrity");
  return data.books;
}
