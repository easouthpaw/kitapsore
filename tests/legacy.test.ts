import { readFileSync } from "node:fs";
import { test, expect } from "vitest";
import { readFile } from "../src/store";

test.each(["legacy.json", "library-v1.zip"])(
  "reads archived %s without merging copies",
  async (name) => {
    const bytes = readFileSync(new URL("./fixtures/" + name, import.meta.url));
    const books = await readFile(new File([new Uint8Array(bytes)], name));
    expect(books.map((b) => b.id)).toEqual(["copy-a", "copy-b", "copy-c"]);
    expect(new Set(books.map((b) => b.title)).size).toBe(1);
    expect(new Set(books.map((b) => b.publisher)).size).toBe(2);
    expect(books[0].isbn).toBe(books[1].isbn);
    expect(books[0].isbn).not.toBe(books[2].isbn);
    expect(books.map((b) => b.reflection)).toEqual([
      "private-guest-a",
      "private-guest-b",
      "private-guest-c",
    ]);
    expect(books.every((b) => !b.visible && b.summary === "Архив")).toBe(true);
    expect(books[1].loan).toBe("Reader B");
    expect(books[2].year).toBe("2024");
    if (name.endsWith(".zip")) {
      expect(books[0].quotes[0]).toMatchObject({
        note: "private-note",
        visible: false,
      });
      expect(books[0].events[0].page).toBe(21);
      expect(books[0].cover).toMatch(/^data:image\/png;base64,/);
    }
  },
);
