import { useState } from "react";
import type { Book } from "./book";
import type { T } from "./main";

export function RelatedBooks({
  current,
  books,
  open,
  disabled,
  t,
}: {
  current: Book;
  books: Book[];
  open: (id: string) => void;
  disabled: boolean;
  t: T;
}) {
  const [limit, setLimit] = useState(10);
  const name = current.author.trim();
  if (!name) return null;
  const other = books.filter(
    (item) =>
      item.id !== current.id &&
      item.author.trim() === name &&
      (item.status === "wish") === (current.status === "wish"),
  );
  if (!other.length) return null;
  return (
    <details className="related-books">
      <summary>
        {current.status === "wish"
          ? t(
              "Автордың қалаулардағы кітаптары",
              "Ещё в желаниях у этого автора",
            )
          : t(
              "Автордың сөредегі кітаптары",
              "Ещё на полке у этого автора",
            )}{" "}
        · {other.length}
      </summary>
      {other.slice(0, limit).map((item) => (
        <button
          key={item.id}
          type="button"
          disabled={disabled}
          onClick={() => open(item.id)}
        >
          <strong>{item.title}</strong>
          <small>
            {[
              item.publisher,
              item.year,
              item.language,
              item.translator,
              item.isbn,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </button>
      ))}
      {other.length > limit && (
        <button onClick={() => setLimit(limit + 10)}>
          {t("Тағы көрсету", "Показать ещё")}
        </button>
      )}
    </details>
  );
}
