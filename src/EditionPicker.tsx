import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Book } from "./book";
import type { T } from "./main";
import { metadata, type Edition, type EditionField } from "./editions";
import { editionSearch } from "./editionSearch";

type Props = {
  book: Book;
  t: T;
  patch: (update: Partial<Book>) => void;
};

function info(item: Edition, t: T) {
  return [
    item.author,
    item.publisher,
    item.year,
    item.language,
    item.translator && t("Аударма", "Перевод") + " · " + item.translator,
    item.pages ? item.pages + t(" бет", " стр.") : "",
    item.isbn && "ISBN " + item.isbn,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function EditionPicker({ book, t, patch }: Props) {
  const [api] = useState(editionSearch);
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [results, setResults] = useState<Edition[]>([]);
  const [preview, setPreview] = useState<Edition | null>(null);
  const automatic = useRef<Partial<Record<EditionField, string | number>>>({});
  const [replace, setReplace] = useState<
    Partial<Record<EditionField, string | number>>
  >({});
  const labels: Record<EditionField, string> = {
    title: t("Атауы", "Название"),
    author: "Автор",
    publisher: t("Баспа", "Издательство"),
    year: t("Жыл", "Год"),
    language: t("Тіл", "Язык"),
    translator: t("Аудармашы", "Переводчик"),
    pages: t("Бет саны", "Страниц"),
    isbn: "ISBN",
    summary: t("Аннотация", "Аннотация"),
  };
  useEffect(() => () => active.current?.abort(), []);
  // A late reply for the previous title or scan must not replace a new choice.
  useEffect(() => {
    active.current?.abort();
    setResults([]);
    setPreview(null);
    setNotice("");
    setBusy(false);
  }, [book.title, book.author, book.isbn]);
  function clear() {
    active.current?.abort();
    setResults([]);
    setPreview(null);
    setNotice("");
    setBusy(false);
  }
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setPreview(null);
    setReplace({});
    setNotice("");
    try {
      await task(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof Error ? error.message : "";
      setNotice(
        code === "isbn"
          ? t("ISBN тексеріңіз.", "Проверьте ISBN.")
          : code === "limit"
            ? t(
                "Сұрау шегі таусылды. Кейінірек қайталаңыз.",
                "Лимит запросов исчерпан. Попробуйте позже.",
              )
            : code === "mismatch"
              ? t(
                  "Басылым деректері сәйкес келмейді.",
                  "Сведения об издании не совпадают.",
                )
              : t(
                  "Дереккөз қолжетімсіз. Қолмен енгізіңіз.",
                  "Источник недоступен. Можно заполнить вручную.",
                ),
      );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function show(items: Edition[]) {
    setResults([...new Map(items.map((item) => [item.id, item])).values()]);
    if (!items.length) setNotice(t("Табылмады", "Ничего не найдено"));
  }
  function search(provider: Edition["source"]) {
    setResults([]);
    void run(async (signal) => {
      let items: Edition[];
      try {
        items = await api.find(book, provider, signal);
      } catch (error) {
        signal.throwIfAborted();
        if (
          provider !== "Google Books" ||
          (error instanceof Error && error.message === "isbn")
        )
          throw error;
        items = await api.find(book, "Open Library", signal);
        signal.throwIfAborted();
        if (items.length)
          setNotice(
            error instanceof Error && error.message === "limit"
              ? t(
                  "Google Books шегі таусылды. Open Library нәтижелері.",
                  "Лимит Google Books исчерпан. Показаны результаты Open Library.",
                )
              : t(
                  "Google Books қолжетімсіз. Open Library нәтижелері.",
                  "Google Books недоступен. Показаны результаты Open Library.",
                ),
          );
      }
      signal.throwIfAborted();
      show(items);
    });
  }
  function protectedField(key: EditionField) {
    return !!book[key] && book[key] !== automatic.current[key];
  }
  function apply(item: Edition) {
    const fields = metadata.filter(
      (key) => !protectedField(key) || replace[key] === book[key],
    );
    const update = Object.fromEntries(fields.map((key) => [key, item[key]]));
    automatic.current = update;
    patch({
      ...update,
      source: item.source + " " + item.id + " " + new Date().toISOString(),
    });
    clear();
  }
  const disabled = !book.title.trim() && !book.isbn.trim();
  const conflicts = preview
    ? metadata.filter(
        (key) => protectedField(key) && book[key] !== preview[key],
      )
    : [];
  return (
    <div className="edition-picker">
      <div className="actions">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => search("Google Books")}
        >
          <Search />
          Google Books
        </button>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => search("Open Library")}
        >
          Open Library
        </button>
        {(results.length > 0 || busy || notice) && (
          <button type="button" onClick={clear}>
            {busy
              ? t("Тоқтату", "Отменить поиск")
              : t("Жабу", "Скрыть результаты")}
          </button>
        )}
      </div>
      <small>
        {t(
          "Іздеу үшін ISBN немесе атауы мен авторы жіберіледі. Google Books қолжетімсіз болса, сұрау Open Library қызметіне жіберіледі.",
          "Поиск отправляет ISBN либо название и автора. Если Google Books недоступен, запрос получит Open Library.",
        )}
      </small>
      {(busy || notice) && (
        <p role="status">{busy ? t("Іздеу…", "Поиск…") : notice}</p>
      )}
      {preview ? (
        <div className="edition-preview">
          <strong>
            {preview.source} · {preview.title}
          </strong>
          <p>{info(preview, t)}</p>
          <a
            href={
              preview.source === "Open Library"
                ? "https://openlibrary.org" + preview.id
                : "https://books.google.com/books?id=" +
                  encodeURIComponent(preview.id)
            }
            target="_blank"
            rel="noreferrer"
          >
            {t("Дереккөзді тексеру", "Проверить источник")}
          </a>
          {preview.summary && (
            <p className="edition-summary">{preview.summary}</p>
          )}
          {preview.cover && (
            <a
              className="edition-cover"
              href={preview.cover}
              target="_blank"
              rel="noreferrer"
            >
              <img
                src={preview.cover}
                referrerPolicy="no-referrer"
                key={preview.cover}
                alt=""
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
              {t("Мұқабаны ашу", "Открыть обложку")}
            </a>
          )}
          {conflicts.length > 0 && (
            <p>
              {t(
                "Өз жазбаларыңызды ауыстыру үшін өрістерді таңдаңыз.",
                "Отметьте поля, в которых хотите заменить свои данные.",
              )}
            </p>
          )}
          {conflicts.map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={replace[key] === book[key]}
                onChange={(event) =>
                  setReplace({
                    ...replace,
                    [key]: event.target.checked ? book[key] : undefined,
                  })
                }
              />
              {labels[key]} · {String(book[key]).slice(0, 100)} →{" "}
              {preview[key] || t("тазарту", "очистить")}
            </label>
          ))}
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() => apply(preview)}
            >
              {t("Басылымды қолдану", "Применить издание")}
            </button>
            <button type="button" onClick={() => setPreview(null)}>
              {t("Артқа", "К результатам")}
            </button>
          </div>
        </div>
      ) : (
        <div className="edition-results">
          {results.map((item) => (
            <div key={item.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async (signal) => {
                    const detail = await api.details(item, signal);
                    signal.throwIfAborted();
                    setPreview(detail);
                  })
                }
              >
                <strong>{item.title}</strong>
                <small>
                  {item.source} · {info(item, t)}
                </small>
              </button>
              {item.work && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async (signal) => {
                      const siblings = await api.alternatives(item, signal);
                      signal.throwIfAborted();
                      show([item, ...siblings]);
                    })
                  }
                >
                  {t("Басқа басылымдар", "Другие издания")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
