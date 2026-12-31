import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const folder = process.argv[2] || "public";
const assets = {
  "reader.png":
    "7c43b954424fe79395a10449f4235a1cebee8da481f504f72f07b977a4903b4d",
  "books.webp":
    "bd37fba621133623368987f792dd131c576abc111365c83d801608ac4e61c27f",
  "footer.webp":
    "827c4f9ba10c6ef292b9bd96e034af999e3b3695963dc5b427449799985244fe",
  "KitapSore-sample.zip": null,
  "Onest-LICENSE.txt": null,
  "icon.svg": null,
};
for (const [file, expected] of Object.entries(assets)) {
  const path = join(folder, file);
  const bytes = existsSync(path) && readFileSync(path);
  if (
    !bytes?.length ||
    (expected && createHash("sha256").update(bytes).digest("hex") !== expected)
  )
    throw Error("Missing or unexpected release asset: " + path);
}
console.log("Verified required files in " + folder);
