import { isbnOk } from "./store";

export const metadata = [
  "title",
  "author",
  "publisher",
  "year",
  "language",
  "translator",
  "isbn",
  "pages",
  "summary",
] as const;
export type EditionField = (typeof metadata)[number];
export type Edition = {
  source: "Google Books" | "Open Library";
  id: string;
  work?: string;
  cover?: string;
  pages: number;
} & Record<Exclude<EditionField, "pages">, string>;

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}
function items(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function text(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 30000) : "";
}
function names(value: unknown) {
  return items(value).map(text).filter(Boolean).join(", ").slice(0, 30000);
}
function year(value: unknown) {
  return text(value).match(/\b\d{4}\b/)?.[0] ?? "";
}
function pages(value: unknown) {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 1000000
    ? value
    : 0;
}
export function cleanIsbn(value: string) {
  return value.replace(/[\s\u2010-\u2015-]/gu, "").toUpperCase();
}
function identity(value: string) {
  return value.length === 10 ? "978" + value.slice(0, 9) : value.slice(0, 12);
}
function identifier(raw: unknown[], requested: string) {
  const valid = raw.map((value) => cleanIsbn(text(value))).filter(isbnOk);
  if (requested)
    return valid.some((isbn) => identity(isbn) === identity(requested))
      ? requested
      : "";
  return valid.find((isbn) => isbn.length === 13) ?? valid[0] ?? "";
}

export function googleEditions(data: unknown, isbn = ""): Edition[] {
  return items(object(data).items).flatMap((entry): Edition[] => {
    const id = text(object(entry).id);
    const volume = object(object(entry).volumeInfo);
    const title = text(volume.title);
    if (!/^[\w-]+$/.test(id) || !title || title.length > 500) return [];
    const number = identifier(
      items(volume.industryIdentifiers)
        .filter((item) =>
          ["ISBN_10", "ISBN_13"].includes(text(object(item).type)),
        )
        .map((item) => object(item).identifier),
      isbn,
    );
    if (isbn && !number) return [];
    const images = object(volume.imageLinks);
    const cover = text(images.thumbnail || images.smallThumbnail).replace(
      /^http:/,
      "https:",
    );
    return [
      {
        id,
        title,
        source: "Google Books",
        author: names(volume.authors),
        isbn: number,
        publisher: text(volume.publisher),
        year: year(volume.publishedDate),
        pages: pages(volume.pageCount),
        language: text(volume.language),
        translator: "",
        summary: text(volume.description),
        cover: /^https:\/\/books\.google\.(com|kz)\//.test(cover)
          ? cover
          : undefined,
      },
    ];
  });
}

function openEdition(
  entry: unknown,
  author: string,
  work: string,
  requested: string,
): Edition[] {
  const row = object(entry);
  const id = text(row.key);
  const title = text(row.title);
  if (!/^\/books\/OL\d+M$/.test(id) || !title || title.length > 500) return [];
  const isbn = identifier(
    [...items(row.isbn_13), ...items(row.isbn_10), ...items(row.isbn)],
    requested,
  );
  if (requested && !isbn) return [];
  const image =
    items(row.covers).find((item) => typeof item === "number" && item > 0) ??
    row.cover_i;
  const language = items(row.languages)
    .map((item) => text(object(item).key).replace(/^\/languages\//, ""))
    .filter(Boolean)
    .join(", ");
  const translator = items(row.contributors)
    .filter((item) => text(object(item).role).toLowerCase() === "translator")
    .map((item) => text(object(item).name))
    .filter(Boolean)
    .join(", ");
  return [
    {
      id,
      title,
      author,
      source: "Open Library",
      isbn,
      work: /^\/works\/OL\d+W$/.test(work) ? work : undefined,
      language: language || names(row.language),
      publisher: names(row.publishers) || names(row.publisher),
      year: year(items(row.publish_date)[0] ?? row.publish_date),
      pages: pages(row.number_of_pages),
      translator,
      summary: text(row.description) || text(object(row.description).value),
      cover:
        typeof image === "number" && Number.isSafeInteger(image) && image > 0
          ? "https://covers.openlibrary.org/b/id/" +
            image +
            "-L.jpg?default=false"
          : undefined,
    },
  ];
}

export function openSearch(data: unknown, isbn = "") {
  return items(object(data).docs).flatMap((entry) => {
    const work = object(entry);
    return items(object(work.editions).docs).flatMap((row) =>
      openEdition(row, names(work.author_name), text(work.key), isbn),
    );
  });
}
export function workEditions(data: unknown, selected: Edition) {
  return items(object(data).entries).flatMap((row) =>
    openEdition(row, selected.author, selected.work ?? "", ""),
  );
}
export function editionDetails(data: unknown, selected: Edition) {
  if (object(data).key !== selected.id) throw Error("mismatch");
  const [detail] = openEdition(data, selected.author, selected.work ?? "", "");
  if (!detail) throw Error("mismatch");
  if (
    selected.isbn &&
    detail.isbn &&
    identity(selected.isbn) !== identity(detail.isbn)
  )
    throw Error("mismatch");
  return {
    ...detail,
    isbn: selected.isbn || detail.isbn,
    language: detail.language || selected.language,
    publisher: detail.publisher || selected.publisher,
    year: detail.year || selected.year,
    cover: detail.cover || selected.cover,
  };
}
