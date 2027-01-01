import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { schema } from "../src/book";
import { parseBackup } from "../src/parseBackup";
import {
  restoreVerifiedShelf,
  splitLibrary,
  verifyLibrary,
  type Library,
} from "../src/migration";

const owner = "guest";
async function fixture(name = "library-v1.zip") {
  const bytes = readFileSync(new URL("./fixtures/" + name, import.meta.url));
  const books = await parseBackup(new File([new Uint8Array(bytes)], name));
  return books.map((book) => ({ ...book, owner }));
}

test.each(["legacy.json", "library-v1.zip"])(
  "lossless stable split of %s",
  async (name) => {
    const rows = await fixture(name);
    const snapshot = structuredClone(rows);
    const library = splitLibrary(owner, rows);
    expect(library.authors).toHaveLength(1);
    expect(library.works).toHaveLength(1);
    expect(library.editions).toHaveLength(2);
    expect(library.copies.map((c) => [c.id, c.editionId])).toEqual([
      ["copy-a", "copy-a"],
      ["copy-b", "copy-a"],
      ["copy-c", "copy-c"],
    ]);
    expect(library.copies[0]).not.toHaveProperty("cover");
    expect(library.media).toHaveLength(name.endsWith("zip") ? 1 : 0);
    await verifyLibrary(rows, library);
    expect(splitLibrary(owner, [...rows].reverse())).toEqual(library);
    expect(rows).toEqual(snapshot);
  },
);

test("restore the shelf in source order without leaking keys or sharing private notes", async () => {
  const rows = await fixture();
  rows[1].spine = rows[0].cover;
  rows[0].order = 90;
  rows[1].order = 10;
  rows.reverse();
  const graph = splitLibrary(owner, rows);
  graph.editions.reverse();
  graph.media.reverse();
  const shelf = await restoreVerifiedShelf(rows, graph);
  expect(shelf).toStrictEqual(rows.map((row) => schema.parse(row)));
  shelf[2].quotes[0].note = "edited";
  expect(graph.copies[0].quotes[0].note).toBe("private-note");
  expect(rows[2].quotes[0].note).toBe("private-note");
  expect(await restoreVerifiedShelf([], splitLibrary(owner, []))).toEqual([]);
});

test("refuse a partially valid shelf when the last copy is stale", async () => {
  const rows = await fixture();
  const graph = splitLibrary(owner, rows);
  graph.copies[2].order++;
  await expect(restoreVerifiedShelf(rows, graph)).rejects.toThrow(
    "changed field: order",
  );
});

test("same ISBN, missing metadata and anonymous titles remain separate", async () => {
  const [first] = await fixture();
  const rows = [
    first,
    ...[
      { publisher: "Other" },
      { author: "Other" },
      { year: "" },
      { year: "" },
      { author: "" },
      { author: "" },
      { translator: "Other" },
      { pages: 999 },
    ].map((changes, i) => ({ ...first, ...changes, id: String(i) })),
  ];
  const library = splitLibrary(owner, rows);
  expect(library.editions).toHaveLength(rows.length);
  expect(library.works).toHaveLength(4);
  expect(library.authors).toHaveLength(2);
  await verifyLibrary(rows, library);
});

test("copy-specific spine, history, quotes and private notes survive independently", async () => {
  const rows = await fixture();
  rows[1].spine = rows[0].cover;
  const graph = splitLibrary(owner, rows);
  expect(graph.media.map((m) => [m.copyId, m.kind, m.blob.type])).toEqual([
    ["copy-a", "cover", "image/png"],
    ["copy-b", "spine", "image/png"],
  ]);
  await verifyLibrary(rows, graph);
  graph.copies[0].quotes[0].note = "changed";
  expect(rows[0].quotes[0].note).toBe("private-note");
  await expect(verifyLibrary(rows, graph)).rejects.toThrow("quotes");
});

test("reject mixed ownership, duplicate IDs and invalid base64", async () => {
  const [row] = await fixture();
  expect(() => splitLibrary(owner, [row, { ...row, owner: "other" }])).toThrow(
    "wrong owner",
  );
  expect(() => splitLibrary(owner, [row, row])).toThrow("duplicate");
  expect(() =>
    splitLibrary(owner, [{ ...row, cover: "data:image/png;base64,A" }]),
  ).toThrow();
  const plain = { ...schema.parse({ id: "one", title: "One" }), owner };
  await verifyLibrary([plain], splitLibrary(owner, [plain]));
  await verifyLibrary([], splitLibrary(owner, []));
});

const failures: [string, (library: Library) => void][] = [
  [
    "missing edition",
    (l) => {
      l.copies[0].editionId = "unknown";
    },
  ],
  [
    "missing author",
    (l) => {
      l.authors.pop();
    },
  ],
  [
    "missing work",
    (l) => {
      l.works.pop();
    },
  ],
  [
    "missing copy",
    (l) => {
      l.copies.pop();
    },
  ],
  [
    "missing media",
    (l) => {
      l.media[0].copyId = "copy-b";
    },
  ],
  [
    "invalid identity",
    (l) => {
      l.editions[0].owner = "other";
    },
  ],
  [
    "unreferenced record",
    (l) => {
      l.works.push({ ...l.works[0], id: "extra" });
    },
  ],
  [
    "changed image",
    (l) => {
      l.media[0].blob = new Blob(["bad"], { type: "image/png" });
    },
  ],
  [
    "changed field: reflection",
    (l) => {
      l.copies[0].reflection = "other";
    },
  ],
];
test.each(failures)(
  "integrity check detects %s",
  async (message, breakLink) => {
    const rows = await fixture();
    const library = splitLibrary(owner, rows);
    breakLink(library);
    await expect(verifyLibrary(rows, library)).rejects.toThrow(message);
  },
);

test("image validation detects a single changed byte with matching size and type", async () => {
  const [row] = await fixture();
  const library = splitLibrary(owner, [row]);
  const item = library.media[0];
  const bytes = new Uint8Array(await item.blob.arrayBuffer());
  bytes[bytes.length - 1] ^= 1;
  item.blob = new Blob([bytes], { type: item.blob.type });
  await expect(verifyLibrary([row], library)).rejects.toThrow("changed image");
});
