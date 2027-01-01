import { expect, test } from "vitest";
import { schema } from "../src/book";
import { authorIndex, bookSearch } from "../src/shelfSearch";

const book = schema.parse({
  id: "one",
  title: "Абай   жолы",
  author: "Мұхтар Әуезов",
  isbn: "978-601-00-0000-0",
  publisher: "Éditions",
  series: "Қазақ әдебиеті",
});

test("search respects letters, whitespace, Unicode equivalence and ISBN separators", () => {
  for (const query of [
    " абай\u00a0жолы ",
    "МҰХТАР",
    "әуезов",
    "E\u0301DITIONS",
    "әдебиеті",
    "9786010000000",
    "978 601–00",
  ]) {
    expect(bookSearch(query)(book), query).toBe(true);
  }
  expect(bookSearch("Ауезов")(book)).toBe(false);
  expect(bookSearch("жолы Мұхтар")(book)).toBe(false);
});

test("catalog counts local copies without combining similar names or wish entries", () => {
  const index = authorIndex(
    [
      book,
      { ...book, author: " Мұхтар Әуезов " },
      { ...book, author: "М. Әуезов" },
      { ...book, author: " " },
      { ...book, status: "wish" },
    ],
    "kk",
  );
  expect(Object.fromEntries(index)).toEqual({
    "Мұхтар Әуезов": 2,
    "М. Әуезов": 1,
  });
});
