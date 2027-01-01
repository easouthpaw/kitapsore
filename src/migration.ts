import { type Book, schema, storedBook } from "./book";

type Identity = { owner: string; id: string };
type Source = Book & { owner: string };
type Author = Identity & { name: string };
type Work = Identity & {
  authorId: string | null;
  title: string;
  genre: string;
};
type Publication = Pick<
  Book,
  | "publisher"
  | "series"
  | "language"
  | "year"
  | "isbn"
  | "translator"
  | "summary"
  | "pages"
>;
type Edition = Identity & Publication & { workId: string };
type Picture = "cover" | "spine";
type Media = Identity & { copyId: string; kind: Picture; blob: Blob };
type Copy = Identity &
  Omit<Book, keyof Publication | "author" | "title" | "genre" | Picture> & {
    editionId: string;
  };

export type Library = {
  owner: string;
  authors: Author[];
  works: Work[];
  editions: Edition[];
  copies: Copy[];
  media: Media[];
};

function decode(url: string) {
  const comma = url.indexOf(",");
  const type = url.slice(5, url.indexOf(";"));
  const binary = atob(url.slice(comma + 1));
  if (!binary.length) throw Error("empty image");
  return { binary, type };
}

// One owner per run. Derived IDs use the first source ID in stable key order.
// Do not use this batch conversion to assign IDs during incremental imports.
export function splitLibrary(owner: string, books: readonly Source[]): Library {
  if (!owner) throw Error("missing owner");
  const authors = new Map<string, Author>();
  const works = new Map<string, Work>();
  const editions = new Map<string, Edition>();
  const copies: Copy[] = [];
  const media: Media[] = [];
  const ids = new Set<string>();
  for (const input of [...books].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    if (input.owner !== owner) throw Error("wrong owner");
    const book = storedBook(input);
    const {
      author,
      title,
      genre,
      publisher,
      series,
      language,
      year,
      isbn,
      translator,
      summary,
      pages,
      cover,
      spine,
      ...copy
    } = book;
    const { id } = copy;
    if (ids.has(id)) throw Error("duplicate copy");
    ids.add(id);
    if (author && !authors.has(author))
      authors.set(author, { owner, id, name: author });
    const authorId = authors.get(author)?.id ?? null;
    const workKey = JSON.stringify([
      authorId,
      title,
      genre,
      author.trim() ? null : id,
    ]);
    const work = works.get(workKey) ?? { owner, id, authorId, title, genre };
    works.set(workKey, work);
    const publication = {
      publisher,
      series,
      language,
      year,
      isbn,
      translator,
      summary,
      pages,
    };
    const complete = isbn.trim() && publisher.trim() && year.trim();
    const key = JSON.stringify([work.id, publication, complete ? null : id]);
    const edition = editions.get(key) ?? {
      owner,
      id,
      workId: work.id,
      ...publication,
    };
    editions.set(key, edition);
    copies.push({ ...copy, owner, editionId: edition.id });
    for (const kind of ["cover", "spine"] as const) {
      const url = kind === "cover" ? cover : spine;
      if (!url) continue;
      const { binary, type } = decode(url);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      media.push({
        owner,
        id: id + ":" + kind,
        copyId: id,
        kind,
        blob: new Blob([bytes], { type }),
      });
    }
  }
  return {
    owner,
    authors: [...authors.values()],
    works: [...works.values()],
    editions: [...editions.values()],
    copies,
    media,
  };
}

// Check every source field and image against the linked records before any cutover.
async function verifyRows(
  source: readonly Source[],
  library: Library,
  shelf?: Book[],
) {
  const { owner } = library;
  function index<T extends Identity>(rows: T[]) {
    const map = new Map<string, T>();
    for (const row of rows) {
      if (row.owner !== owner || !row.id || map.has(row.id))
        throw Error("invalid identity");
      map.set(row.id, row);
    }
    return map;
  }
  const authors = index(library.authors);
  const works = index(library.works);
  const editions = index(library.editions);
  const copies = index(library.copies);
  const media = index(library.media);
  const usedAuthors = new Set<string>(),
    usedWorks = new Set<string>(),
    usedEditions = new Set<string>();
  for (const input of source) {
    if (input.owner !== owner) throw Error("wrong owner");
    const book = storedBook(input);
    const copy = copies.get(book.id);
    if (!copy) throw Error("missing copy");
    copies.delete(book.id);
    const edition = editions.get(copy.editionId);
    if (!edition) throw Error("missing edition");
    const work = works.get(edition.workId);
    if (!work) throw Error("missing work");
    const author = work.authorId === null ? null : authors.get(work.authorId);
    if (author === undefined) throw Error("missing author");
    if (author) usedAuthors.add(author.id);
    usedWorks.add(work.id);
    usedEditions.add(edition.id);
    const restored: Book = {
      ...edition,
      ...copy,
      title: work.title,
      genre: work.genre,
      author: author?.name ?? "",
    };
    for (const field of Object.keys(schema.shape) as (keyof Book)[]) {
      if (field === "cover" || field === "spine") {
        const url = book[field];
        if (!url) {
          if (restored[field] !== undefined) throw Error("unexpected image");
          continue;
        }
        const id = book.id + ":" + field;
        const item = media.get(id);
        if (!item || item.copyId !== book.id || item.kind !== field)
          throw Error("missing media");
        const { binary, type } = decode(url);
        if (item.blob.type !== type || binary.length !== item.blob.size)
          throw Error("changed image");
        // Compare the decoded string directly to avoid another full-size buffer.
        const actual = new Uint8Array(await item.blob.arrayBuffer());
        for (let i = 0; i < binary.length; i++) {
          if (binary.charCodeAt(i) !== actual[i]) throw Error("changed image");
        }
        // Reuse the exact data URL only after matching the original Blob byte for byte.
        restored[field] = url;
        media.delete(id);
      } else if (
        JSON.stringify(restored[field]) !== JSON.stringify(book[field])
      ) {
        throw Error("changed field: " + field);
      }
    }
    // Strip internal keys and detach nested arrays in source order.
    shelf?.push(schema.parse(restored));
  }
  if (
    copies.size ||
    media.size ||
    usedAuthors.size !== authors.size ||
    usedWorks.size !== works.size ||
    usedEditions.size !== editions.size
  )
    throw Error("unreferenced record");
}

export const verifyLibrary = (source: readonly Source[], library: Library) =>
  verifyRows(source, library);

export async function restoreVerifiedShelf(
  source: readonly Source[],
  library: Library,
) {
  const shelf: Book[] = [];
  await verifyRows(source, library, shelf);
  return shelf;
}
