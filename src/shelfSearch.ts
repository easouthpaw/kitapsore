import type { Book } from "./book";

export function searchText(value: string) {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

function isbnDigits(value: string) {
  return value.replace(/[\s\u2010-\u2015-]/gu, "").toLowerCase();
}

export function bookSearch(input: string) {
  const query = searchText(input);
  const digits = isbnDigits(query);
  const isbn = /^\d{3,}[\dx]?$/.test(digits);
  return (book: Book) =>
    !query ||
    (isbn && isbnDigits(book.isbn).includes(digits)) ||
    [book.title, book.author, book.isbn, book.publisher, book.series].some(
      (field) => searchText(field).includes(query),
    ) ||
    book.quotes.some((quote) => searchText(quote.body).includes(query));
}

export function authorIndex(books: readonly Book[], language: string) {
  const counts = new Map<string, number>();
  for (const book of books) {
    const author = book.author.trim();
    if (book.status === "wish" || !author) continue;
    counts.set(author, (counts.get(author) ?? 0) + 1);
  }
  const collator = new Intl.Collator(language);
  return [...counts].sort(([a], [b]) => collator.compare(a, b));
}
