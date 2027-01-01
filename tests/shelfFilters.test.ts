import { expect, test } from "vitest";
import { schema } from "../src/book";
import { filterGroups, matchFilters } from "../src/shelfFilters";

const book = schema.parse({
  id: "one",
  title: "One",
  author: " Абай ",
  publisher: "Жазушы",
  collection: "Проза,   Избранное, Проза, ",
  language: "Қазақша",
});
const other = { ...book, id: "two", author: "Автор", publisher: "Абай" };

test("field names disambiguate identical labels", () => {
  const matches = matchFilters([{ field: "author", value: "Абай" }]);
  expect([book, other].filter(matches)).toEqual([book]);
  expect([book, other].filter(matchFilters([]))).toHaveLength(2);
});

test("combine fields and accept alternatives in a field", () => {
  const matches = matchFilters([
    { field: "author", value: "Абай" },
    { field: "author", value: "Автор" },
    { field: "collection", value: "Избранное" },
    { field: "language", value: "Қазақша" },
  ]);
  expect(matches(book)).toBe(true);
  expect(matches(other)).toBe(true);
  expect(matches({ ...book, collection: "Избранное 2" })).toBe(false);
  expect(matches({ ...other, language: "Русский" })).toBe(false);
});

test("choices are unique and scoped to the shelf", () => {
  const wish = { ...other, author: "Другой", status: "wish" as const };
  const groups = filterGroups([book, wish], false);
  expect(groups.find((g) => g.field === "author")?.values).toEqual(
    new Set(["Абай"]),
  );
  expect(groups.find((g) => g.field === "collection")?.values).toEqual(
    new Set(["Проза", "Избранное"]),
  );
  expect(
    filterGroups([book, wish], true).some((g) => g.field === "status"),
  ).toBe(false);
});
