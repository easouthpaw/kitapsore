import type { Book } from "./book";

export const fields = [
  "status",
  "author",
  "genre",
  "publisher",
  "language",
  "series",
  "collection",
] as const;
export type Field = (typeof fields)[number];
export type ShelfFilter = { field: Field; value: string };

export function collectionNames(text: string) {
  return text
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

export function filterGroups(books: readonly Book[], wish: boolean | null) {
  const groups = fields.map((field) => ({ field, values: new Set<string>() }));
  for (const book of books) {
    if (wish !== null && (book.status === "wish") !== wish) continue;
    for (const { field, values } of groups) {
      if (field === "collection") {
        for (const name of collectionNames(book.collection)) values.add(name);
      } else {
        const value = book[field].trim();
        if (value) values.add(value);
      }
    }
  }
  return groups.filter(
    ({ field, values }) =>
      values.size && !(wish !== false && field === "status"),
  );
}

// Alternatives within a field, intersection across different fields.
export function matchFilters(filters: readonly ShelfFilter[]) {
  const groups = new Map<Field, Set<string>>();
  for (const { field, value } of filters) {
    const selected = groups.get(field) ?? new Set<string>();
    selected.add(value);
    groups.set(field, selected);
  }
  return (book: Book) => {
    for (const [field, values] of groups) {
      if (field === "collection") {
        if (!collectionNames(book.collection).some((name) => values.has(name)))
          return false;
      } else if (!values.has(book[field].trim())) return false;
    }
    return true;
  };
}
