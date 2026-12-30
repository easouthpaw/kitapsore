import { expect, test } from "vitest";
import { schema, progress, isbnOk, html, snapshot } from "../src/store";
const b = schema.parse({
  title: "<script>alert(1)</script>",
  id: "one",
  pages: 30,
  loan: "private",
  passport: "private",
  reflection: "private",
  quotes: [
    { visible: true, body: "yes", page: "2", note: "private", date: "" },
    { visible: false, body: "private", page: "3", note: "", date: "" },
  ],
});
test("HTML allowlist", () => {
  const result = html(snapshot([b], false, true, false));
  expect(result).not.toContain("private");
  expect(result).not.toContain("<script>");
  expect(result).toContain("yes");
  expect(result).not.toContain("unread");
});
test("progress bounds and cycle", () => {
  expect(progress(b, 100, "reading").current).toBe(30);
  expect(progress(b, -1, "reading").current).toBe(0);
  expect(progress(b, 12, "read").current).toBe(30);
  expect(progress({ ...b, cycle: 2 }, 4, "reading").events.at(-1)?.cycle).toBe(
    2,
  );
});
test("ISBN", () => {
  expect(isbnOk("978-0-306-40615-7")).toBe(true);
  expect(isbnOk("0-306-40615-2")).toBe(true);
  expect(isbnOk("9780306406158")).toBe(false);
});
test("untrusted assets rejected", () =>
  expect(
    schema.safeParse({ ...b, cover: "data:image/svg+xml;base64,abc" }).success,
  ).toBe(false));
