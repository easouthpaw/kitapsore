import { useMemo, useState } from "react";
import type { Book } from "./book";
import type { T } from "./main";
import { saveCollection } from "./collections";
import { collectionNames } from "./shelfFilters";

export function CollectionEditor({
  owner,
  books,
  t,
  saved,
  busy,
  setBusy,
}: {
  owner: string;
  books: Book[];
  t: T;
  saved: (original: string, name: string) => Promise<void>;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const [original, setOriginal] = useState("");
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [members, setMembers] = useState(new Set<string>());
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(50);
  const collections = useMemo(() => {
    const groups = new Map<string, Set<string>>();
    for (const book of books) {
      for (const item of collectionNames(book.collection)) {
        const group = groups.get(item) ?? new Set<string>();
        group.add(book.id);
        groups.set(item, group);
      }
    }
    return groups;
  }, [books]);
  const search = query.trim().toLowerCase();
  const results = books.filter(
    (book) =>
      !search ||
      [book.title, book.author, book.isbn, book.publisher].some((field) =>
        field.toLowerCase().includes(search),
      ),
  );
  function select(value: string) {
    setOriginal(value);
    setName(value);
    setMembers(new Set(collections.get(value)));
    setError("");
    setQuery("");
    setLimit(50);
  }
  async function submit(remove: boolean) {
    if (busy) return;
    if (
      remove &&
      !confirm(
        t(
          "«" + original + "» жинағын жою керек пе? Кітаптар сөреде қалады.",
          "Удалить коллекцию «" + original + "»? Книги останутся на полке.",
        ),
      )
    )
      return;
    const next = remove ? "" : name.trim();
    if (!remove && (!next || next.includes(",")))
      return setError(
        t("Атауды үтірсіз енгізіңіз.", "Введите название без запятых."),
      );
    if (!remove && !members.size)
      return setError(
        t("Кемінде бір кітапты таңдаңыз.", "Выберите хотя бы одну книгу."),
      );
    if (next && next !== original && collections.has(next))
      return setError(
        t("Мұндай жинақ бар.", "Коллекция с таким названием уже есть."),
      );
    setBusy(true);
    setError("");
    let committed = false;
    try {
      await saveCollection(owner, books, {
        original: original || null,
        name: next || null,
        members,
      });
      committed = true;
      await saved(original, next);
    } catch (cause) {
      setError(
        committed
          ? t(
              "Сақталды. Бетті жаңартыңыз.",
              "Сохранено. Обновите страницу, чтобы увидеть изменения.",
            )
          : cause instanceof Error && cause.message === "stale"
            ? t(
                "Сөре өзгерді. Бетті жаңартыңыз.",
                "Полка изменилась. Обновите страницу и повторите.",
              )
            : t(
                "Жинақты сақтау мүмкін болмады.",
                "Не удалось сохранить коллекцию.",
              ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <h2>{t("Жинақтар", "Коллекции")}</h2>
      <fieldset disabled={busy}>
        <label>
          {t("Жинақ", "Коллекция")}
          <select
            value={original}
            onChange={(event) => select(event.target.value)}
          >
            <option value="">{t("Жаңа жинақ", "Новая коллекция")}</option>
            {[...collections.keys()].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          {t("Жинақ атауы", "Название коллекции")}
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          {t("Кітап іздеу", "Поиск книг")}
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(50);
            }}
          />
        </label>
        <p>
          {t("Таңдалды", "Выбрано")} · {members.size}
        </p>
        <div className="collection-books">
          {results.slice(0, limit).map((book) => (
            <label key={book.id}>
              <input
                type="checkbox"
                checked={members.has(book.id)}
                onChange={(event) => {
                  const next = new Set(members);
                  if (event.target.checked) next.add(book.id);
                  else next.delete(book.id);
                  setMembers(next);
                }}
              />
              {[
                book.title,
                book.author,
                book.publisher,
                book.year,
                book.status === "wish" && t("Қалаулар", "Желания"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </label>
          ))}
          {!results.length && (
            <p>{t("Ештеңе табылмады", "Ничего не найдено")}</p>
          )}
          {results.length > limit && (
            <button type="button" onClick={() => setLimit(limit + 50)}>
              {t("Тағы көрсету", "Показать ещё")}
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button className="primary">{t("Сақтау", "Сохранить")}</button>
          {original && (
            <button
              type="button"
              className="danger"
              onClick={() => submit(true)}
            >
              {t("Жинақты жою", "Удалить коллекцию")}
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
