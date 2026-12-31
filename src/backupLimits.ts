import type { Book } from "./book";

export const maxFile = 100_000_000,
  maxManifest = 200_000_000;
export type ImportDefaults = Pick<Book, "id" | "added" | "order">;
