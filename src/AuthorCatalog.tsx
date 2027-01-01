import { useMemo, useState } from "react";
import type { Book } from "./book";
import type { T } from "./main";
import { authorIndex, searchText } from "./shelfSearch";

export function AuthorCatalog({
  books,
  t,
  choose,
}: {
  books: Book[];
  t: T;
  choose: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const language = t("kk", "ru");
  const index = useMemo(() => authorIndex(books, language), [books, language]);
  const search = searchText(query);
  const results = search
    ? index.filter(([name]) => searchText(name).includes(search))
    : index;
  return (
    <>
      <h2>{t("Авторлар", "Авторы")}</h2>
      <label>
        {t("Авторды іздеу", "Найти автора")}
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setLimit(60);
            setQuery(event.target.value);
          }}
        />
      </label>
      <p>{t("Сөредегі кітап саны", "Количество книг на полке")}</p>
      <div className="author-list">
        {results.slice(0, limit).map(([name, count]) => (
          <button key={name} onClick={() => choose(name)}>
            <span>{name}</span>
            <strong>{count}</strong>
          </button>
        ))}
      </div>
      {results.length > limit && (
        <button onClick={() => setLimit(limit + 60)}>
          {t("Тағы көрсету", "Показать ещё")}
        </button>
      )}
      {!results.length && (
        <p>
          {index.length
            ? t("Ештеңе табылмады", "Ничего не найдено")
            : t(
                "Сөредегі кітаптардың авторлары көрсетілмеген.",
                "У книг на полке пока не указаны авторы.",
              )}
        </p>
      )}
    </>
  );
}
