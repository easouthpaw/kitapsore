import { expect, test } from "vitest";
import { schema, storedBook } from "../src/book";
import { restoreVerifiedShelf, splitLibrary } from "../src/migration";
import { snapshot, html, differences } from "../src/store";
import { encodeLibrary, decodeLibrary } from "../src/backupFormat";
import { copyKeys } from "../src/copyFields";
import { zipSync } from "fflate";
import { parseBackup } from "../src/parseBackup";

const plain = schema.parse({
  id: "original",
  title: "One",
  author: "Writer",
  publisher: "Press",
  isbn: "9780140328721",
  year: "1988",
  passport: "legacy note",
});
const fields = {
  purchasedOn: "2026-02-01",
  purchasePrice: "1250,50",
  currency: "KZT",
  purchasePlace: "Private shop",
  binding: "Private binding",
  dimensions: "12 × 15 cm",
  condition: "Private condition",
  giftedBy: "Private friend",
  inscription: "Private inscription",
};
const book = schema.parse({ ...plain, ...fields });

test("legacy notes survive and passport fields belong to individual copies", async () => {
  expect(storedBook(plain)).toEqual(plain);
  expect(differences(plain, book).sort()).toEqual([...copyKeys].sort());
  const owner = "guest";
  const rows = [
    { ...book, owner },
    { ...plain, owner, id: "second" },
  ];
  const split = splitLibrary(owner, rows);
  expect(split.editions).toHaveLength(1);
  expect(split.editions[0]).not.toHaveProperty("giftedBy");
  const restored = await restoreVerifiedShelf(rows, split);
  expect(restored[0]).toEqual(book);
  expect(restored[1].passport).toBe("legacy note");
  expect(restored[1].giftedBy).toBeUndefined();
});
test("ZIP v2 includes the passport, public exports never include it", async () => {
  const data = await encodeLibrary([book]);
  expect(await decodeLibrary(new TextDecoder().decode(data))).toEqual([book]);
  const zip = zipSync({ "library.json": data });
  const restored = await parseBackup(
    new File([new Uint8Array(zip)], "backup.zip"),
  );
  expect(restored).toEqual([book]);
  const publicBooks = snapshot([{ ...book, visible: true }], true, true, true);
  for (const value of [...Object.values(fields), book.passport]) {
    expect(JSON.stringify(publicBooks)).not.toContain(value);
    expect(html(publicBooks)).not.toContain(value);
  }
});
test("reject invalid price or calendar date", () => {
  expect(schema.safeParse({ ...book, purchasePrice: "-200" }).success).toBe(
    false,
  );
  expect(schema.safeParse({ ...book, purchasedOn: "2026-02-29" }).success).toBe(
    false,
  );
});
