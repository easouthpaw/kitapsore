import { readFileSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";
import { test, expect } from "vitest";
import { parseBackup } from "../src/parseBackup";
import { encodeLibrary } from "../src/backupFormat";

test.each(["count", "bytes", "sha256", "scope"])(
  "rejects invalid v2 manifest %s",
  async (key) => {
    const data = JSON.parse(new TextDecoder().decode(await encodeLibrary([])));
    data.manifest[key] = {
      count: 1,
      bytes: 3,
      sha256: "0".repeat(64),
      scope: "profile",
    }[key];
    await expect(
      archive(zipSync({ "library.json": strToU8(JSON.stringify(data)) })),
    ).rejects.toThrow("integrity");
  },
);

const manifest = strToU8(JSON.stringify({ version: 1, books: [] }));
function archive(bytes: Uint8Array) {
  return parseBackup(new File([new Uint8Array(bytes)], "backup.zip"));
}
test.each([0, 6] as const)("reads ZIP compression level %i", async (level) => {
  await expect(
    archive(zipSync({ "library.json": manifest }, { level })),
  ).resolves.toEqual([]);
});
test.each([1, -1, 200_000_001])(
  "checks declared and actual sizes (%i)",
  async (delta) => {
    const zip = zipSync({ "library.json": manifest });
    const view = new DataView(zip.buffer);
    const dir = view.getUint32(zip.length - 6, true);
    for (const offset of [22, dir + 24])
      view.setUint32(offset, manifest.length + delta, true);
    await expect(archive(zip)).rejects.toThrow(
      delta > 200_000_000 ? "limit" : "format",
    );
  },
);
test("rejects a forged checksum even with valid JSON", async () => {
  const zip = zipSync({ "library.json": manifest });
  const dir = new DataView(zip.buffer).getUint32(zip.length - 6, true);
  zip[14] ^= 1;
  zip[dir + 16] ^= 1;
  await expect(archive(zip)).rejects.toThrow("format");
});
test("rejects extra files even with a forged directory count", async () => {
  const zip = zipSync({ "library.json": manifest, extra: new Uint8Array() });
  await expect(archive(zip)).rejects.toThrow("format");
  zip[zip.length - 14] = zip[zip.length - 12] = 1;
  await expect(archive(zip)).rejects.toThrow("format");
});

test.each(["legacy.json", "library-v1.zip"])(
  "reads archived %s without merging copies",
  async (name) => {
    const bytes = readFileSync(new URL("./fixtures/" + name, import.meta.url));
    const books = await parseBackup(new File([new Uint8Array(bytes)], name));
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
