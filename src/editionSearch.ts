import {
  cleanIsbn,
  editionDetails,
  googleEditions,
  openSearch,
  workEditions,
  type Edition,
} from "./editions";
import { isbnOk } from "./store";

const open = "https://openlibrary.org";
const google = "https://www.googleapis.com/books/v1/volumes";
const fields =
  "key,title,author_name,editions,editions.key,editions.title,editions.isbn,editions.publisher,editions.publish_date,editions.language,editions.cover_i";
let nextOpenRequest = 0;
const cooldown = new Map<string, number>();

// Keep search terms and replies in this editor only. No persistent query history.
export function editionSearch() {
  const cache = new Map<string, unknown>();
  async function read(url: string, signal: AbortSignal) {
    signal.throwIfAborted();
    if (cache.has(url)) return cache.get(url);
    const origin = new URL(url).origin;
    if ((cooldown.get(origin) ?? 0) > Date.now()) throw Error("limit");
    if (origin === open) {
      const start = Math.max(Date.now(), nextOpenRequest);
      nextOpenRequest = start + 1050;
      if (start > Date.now())
        await new Promise((resolve) => setTimeout(resolve, start - Date.now()));
      signal.throwIfAborted();
    }
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (response.status === 429) {
      const retry = Number(response.headers.get("Retry-After"));
      cooldown.set(
        origin,
        Date.now() + 1000 * (Number.isFinite(retry) && retry > 0 ? retry : 60),
      );
      throw Error("limit");
    }
    if (!response.ok) throw Error("unavailable");
    const data: unknown = await response.json();
    signal.throwIfAborted();
    if (cache.size >= 15) cache.delete(cache.keys().next().value!);
    cache.set(url, data);
    return data;
  }
  return {
    async find(
      input: { title: string; author: string; isbn: string },
      provider: Edition["source"],
      signal: AbortSignal,
    ) {
      const isbn = cleanIsbn(input.isbn);
      if (isbn && !isbnOk(isbn)) throw Error("isbn");
      const q = isbn
        ? "isbn:" + isbn
        : [input.title.trim(), input.author.trim()].filter(Boolean).join(" ");
      if (!q) throw Error("empty");
      const query = encodeURIComponent(q);
      if (provider === "Google Books")
        return googleEditions(
          await read(
            google + "?q=" + query + "&maxResults=12&printType=books",
            signal,
          ),
          isbn,
        );
      return openSearch(
        await read(
          open + "/search.json?limit=12&fields=" + fields + "&q=" + query,
          signal,
        ),
        isbn,
      );
    },
    async alternatives(edition: Edition, signal: AbortSignal) {
      if (!edition.work || !/^\/works\/OL\d+W$/.test(edition.work))
        throw Error("work");
      return workEditions(
        await read(open + edition.work + "/editions.json?limit=30", signal),
        edition,
      );
    },
    async details(edition: Edition, signal: AbortSignal) {
      if (edition.source === "Google Books") return edition;
      if (!/^\/books\/OL\d+M$/.test(edition.id)) throw Error("edition");
      return editionDetails(
        await read(open + edition.id + ".json", signal),
        edition,
      );
    },
  };
}
