import { expect, test } from "vitest";
import {
  googleEditions,
  openSearch,
  workEditions,
  editionDetails,
} from "../src/editions";

const first = {
  key: "/books/OL111M",
  title: "Title",
  publisher: ["Press A"],
  isbn: ["0140328726"],
  publish_date: ["November 3, 1999"],
  language: ["eng"],
};
const work = {
  key: "/works/OL123W",
  title: "Work",
  author_name: ["Writer"],
  publisher: ["Wrong"],
  number_of_pages_median: 55,
  editions: { docs: [first] },
};
const [edition] = openSearch({ docs: [work] });
test("search only accepts editions and equivalent ISBNs", () => {
  expect(openSearch({ docs: [{ ...work, editions: undefined }] })).toEqual([]);
  expect(openSearch({ docs: [work] }, "9780140328721")).toHaveLength(1);
  expect(openSearch({ docs: [work] }, "9780306406157")).toEqual([]);
  expect(edition).toMatchObject({
    title: "Title",
    publisher: "Press A",
    year: "1999",
    pages: 0,
  });
});
test("same work, different edition preserves missing fields", () => {
  const [second] = workEditions(
    {
      entries: [
        {
          key: "/books/OL222M",
          title: "Title",
          publishers: ["Press B"],
          number_of_pages: 120,
          contributors: [{ role: "Translator", name: "Name" }],
        },
      ],
    },
    edition,
  );
  expect(second).toMatchObject({
    publisher: "Press B",
    pages: 120,
    translator: "Name",
    isbn: "",
    year: "",
    language: "",
  });
  expect(() => editionDetails(first, second)).toThrow("mismatch");
  expect(() =>
    editionDetails({ ...first, isbn: ["9780306406157"] }, edition),
  ).toThrow("mismatch");
  expect(
    editionDetails(
      { ...first, description: { value: "Note" }, number_of_pages: 112 },
      edition,
    ),
  ).toMatchObject({ pages: 112, summary: "Note" });
});
test("Google results ignore unrelated identifiers and unsuitable links", () => {
  const data = {
    items: [
      null,
      {
        id: "g1",
        volumeInfo: {
          title: "One",
          industryIdentifiers: [
            { type: "OTHER", identifier: "9780306406157" },
            { type: "ISBN_13", identifier: "9780140328721" },
          ],
          imageLinks: { thumbnail: "https://books.google.com.example.com/bad" },
        },
      },
    ],
  };
  expect(googleEditions(data, "9780306406157")).toEqual([]);
  expect(googleEditions(data, "0140328726")[0]).toMatchObject({
    isbn: "0140328726",
    cover: undefined,
  });
});
