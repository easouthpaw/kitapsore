import type { Book } from "./book";

export function snapshot(
  books: Book[],
  progress: boolean,
  notes: boolean,
  photos: boolean,
) {
  return books.map((b) => ({
    title: b.title,
    author: b.author,
    ...(progress
      ? { status: b.status, current: b.current, pages: b.pages }
      : {}),
    ...(notes
      ? {
          review: b.visible ? b.reflection : "",
          quotes: b.quotes.filter((q) => q.visible).map((q) => q.body),
        }
      : {}),
    ...(photos ? { cover: b.cover } : {}),
  }));
}
export function html(books: ReturnType<typeof snapshot>, date = new Date()) {
  const esc = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return (
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';img-src data:;style-src \'unsafe-inline\'"><title>KitapSöre</title><style>body{font:18px/1.6 system-ui;max-width:760px;margin:6% auto;padding:18px}details{border-top:1px solid #ddd;padding:18px}summary{cursor:pointer}img{max-width:180px}p{white-space:pre-wrap}</style><h1>KitapSöre</h1>' +
    date.toLocaleDateString() +
    books
      .map(
        (b) =>
          "<details><summary>" +
          esc(b.title) +
          " · " +
          esc(b.author) +
          "</summary>" +
          (b.cover ? '<img src="' + b.cover + '">' : "") +
          (b.status
            ? "<p>" +
              b.status +
              " " +
              b.current +
              "/" +
              (b.pages || "—") +
              "</p>"
            : "") +
          "<p>" +
          esc(b.review || "") +
          "</p>" +
          (b.quotes || [])
            .map((q) => "<blockquote>" + esc(q) + "</blockquote>")
            .join("") +
          "</details>",
      )
      .join("")
  );
}
