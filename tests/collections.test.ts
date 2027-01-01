import { expect, test } from "vitest";
import { collectionChanges } from "../src/collections";

const rows = [
  { id: "a", collection: "Поэзия, Избранное, XX век" },
  { id: "b", collection: "Поэзия" },
  { id: "c", collection: "Избранное" },
];
const change = (
  original: string | null,
  name: string | null,
  ...ids: string[]
) => collectionChanges(rows, { original, name, members: new Set(ids) });

test("create, rename and change membership without losing adjacent collections", () => {
  expect(change(null, " Новое ", "b")).toEqual(
    new Map([["b", "Поэзия, Новое"]]),
  );
  expect(change("Избранное", "Лучшее", "a", "b")).toEqual(
    new Map([
      ["a", "Поэзия, Лучшее, XX век"],
      ["b", "Поэзия, Лучшее"],
      ["c", ""],
    ]),
  );
  expect(change("Избранное", "Избранное", "a", "c").size).toBe(0);
});
test("delete only memberships", () => {
  expect(change("Поэзия", null)).toEqual(
    new Map([
      ["a", "Избранное, XX век"],
      ["b", ""],
    ]),
  );
});
test("reject ambiguous, empty, conflicting and stale collections", () => {
  expect(() => change(null, "a,b", "a")).toThrow("name");
  expect(() => change(null, "a")).toThrow("empty");
  expect(() => change("Поэзия", "Избранное", "b")).toThrow("duplicate");
  expect(() => change("Old", null)).toThrow("stale");
  expect(() => change(null, "New", "missing")).toThrow("stale");
});
