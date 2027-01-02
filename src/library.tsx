import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import {
  X,
  Plus,
  BookOpen,
  Share2,
  LibraryBig,
  LayoutGrid,
  ScanLine,
  Camera,
  GripVertical,
} from "lucide-react";
import {
  schema,
  db,
  saveOrder,
  html,
  snapshot,
  download,
  progress,
  type Book,
} from "./store";
import { statistics } from "./stats";
import { ShelfFilterPicker } from "./ShelfFilterPicker";
import { EditionPicker } from "./EditionPicker";
import { PhotoCrop } from "./PhotoCrop";
import { copyKeys, copyLabels } from "./copyFields";
import { ReadingLog } from "./ReadingLog";
import { RelatedBooks } from "./RelatedBooks";
import { isBookBarcode, scanPhoto } from "./scanIsbn";
import { AuthorCatalog } from "./AuthorCatalog";
import { bookSearch } from "./shelfSearch";
import { CollectionEditor } from "./CollectionEditor";
import { matchFilters, type ShelfFilter } from "./shelfFilters";
import type { T } from "./main";
import { librarySession } from "./librarySession";

// Keep unfinished text in this tab only, until the editor closes.
let readDraft: (() => string) | undefined;
export function bookDraft() {
  return readDraft?.() ?? "";
}
function useBookDraft(read: () => string) {
  useLayoutEffect(() => {
    const { signal } = librarySession();
    readDraft = () => (signal.aborted ? "" : read());
    return () => {
      readDraft = undefined;
    };
  }, [read]);
}
export function Dialog({
  children,
  close,
}: {
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.currentTarget === e.target) close();
      }}
    >
      <section className="inside">
        <button type="button" aria-label="×" className="close" onClick={close}>
          <X />
        </button>
        {children}
      </section>
    </dialog>
  );
}
type Props = { books: Book[]; t: T };
export function Share({ books, t, close }: Props & { close: () => void }) {
  const [ids, select] = useState<string[]>([]),
    [pr, P] = useState(false),
    [notes, N] = useState(false);
  const content = html(
    snapshot(
      books.filter((b) => ids.includes(b.id)),
      pr,
      notes,
      false,
    ),
  );
  return (
    <Dialog close={close}>
      <h2>{t("Бөлісу", "Поделиться")}</h2>
      <p>
        {t(
          "Тек таңдалған кітаптар. Жеке жазбалар мен суреттер қосылмайды.",
          "Только выбранные книги. Личные записи и фотографии исключены.",
        )}
      </p>
      {books.map((b) => (
        <label key={b.id}>
          <input
            type="checkbox"
            onChange={(e) =>
              select(
                e.target.checked
                  ? [...ids, b.id]
                  : ids.filter((x) => x !== b.id),
              )
            }
          />
          {b.title}
        </label>
      ))}
      <hr />
      <label>
        <input type="checkbox" onChange={(e) => P(e.target.checked)} />
        {t("Оқу барысы", "Прогресс")}
      </label>
      <label>
        <input type="checkbox" onChange={(e) => N(e.target.checked)} />
        {t("Ашық жазбалар", "Публичные цитаты и отзывы")}
      </label>
      <iframe title="Preview" sandbox="" srcDoc={content} />
      <p>
        {t(
          "Сілтеме бапталмаған. HTML файлын жіберіңіз.",
          "Облачная ссылка не настроена. Можно отправить HTML-файл.",
        )}
      </p>
      <button
        className="primary"
        disabled={!ids.length}
        onClick={() => download("KitapSore.html", content, "text/html")}
      >
        HTML ↓
      </button>
    </Dialog>
  );
}
type Save = (b: Book) => Promise<void>;
function Editor({
  book,
  t,
  save,
  close,
}: {
  book: Book;
  t: T;
  save: Save;
  close: () => void;
}) {
  const [b, set] = useState(book),
    [err, E] = useState(""),
    [camera, C] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const [crop, setCrop] = useState<{
    image: HTMLCanvasElement;
    field: "cover" | "spine";
  } | null>(null);
  const photoRevision = useRef(0);
  const [recognized, setRecognized] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const recognition = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      photoRevision.current++;
      recognition.current?.abort();
    },
    [],
  );
  const patch = (p: Partial<Book>) => set((v) => ({ ...v, ...p }));
  useEffect(() => {
    if (!camera) return;
    let stopped = false,
      stop: undefined | (() => void);
    import("@zxing/browser")
      .then(async (z) => {
        if (stopped) return;
        const scanner = new z.BrowserMultiFormatReader();
        const controls = await scanner.decodeFromVideoDevice(
          undefined,
          video.current!,
          (result) => {
            if (!stopped && result && isBookBarcode(result.getText())) {
              patch({ isbn: result.getText() });
              E("");
              C(false);
            }
          },
        );
        stop = () => controls.stop();
        if (stopped) stop();
      })
      .catch(() => {
        if (stopped) return;
        E(t("Камера қолжетімсіз", "Камера недоступна"));
        C(false);
      });
    return () => {
      stopped = true;
      stop?.();
    };
  }, [camera]);
  async function photo(file: File, k: "cover" | "spine" | "summary" | "isbn") {
    const revision = ++photoRevision.current;
    recognition.current?.abort();
    setRecognizing(false);
    C(false);
    E("");
    try {
      if (
        file.size > 16e6 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      )
        throw Error();
      const img = await createImageBitmap(file);
      const c = document.createElement("canvas"),
        ratio = Math.min(1, 1600 / Math.max(img.width, img.height));
      try {
        if (revision !== photoRevision.current) return;
        c.width = Math.max(1, Math.round(img.width * ratio));
        c.height = Math.max(1, Math.round(img.height * ratio));
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      } finally {
        img.close();
      }
      if (k === "isbn") {
        const code = await scanPhoto(c);
        if (revision !== photoRevision.current) return;
        if (!code) {
          E(
            t(
              "Кітаптың штрихкоды табылмады. ISBN қолмен енгізіңіз.",
              "Штрихкод книги не найден. Введите ISBN вручную.",
            ),
          );
          return;
        }
        patch({ isbn: code });
      } else if (k === "summary") {
        const task = new AbortController();
        recognition.current = task;
        setRecognizing(true);
        try {
          const { readSummary } = await import("./readSummary");
          const summary = await readSummary(c, task.signal);
          if (revision !== photoRevision.current) return;
          if (!summary.trim()) {
            E(t("Мәтін табылмады.", "Текст не найден."));
            return;
          }
          setRecognized(summary.trim());
        } catch {
          if (revision === photoRevision.current && !task.signal.aborted)
            E(
              t(
                "Мәтін танылмады. Интернетті тексеріңіз немесе қолмен енгізіңіз.",
                "Распознавание не удалось. Проверьте подключение или введите текст вручную.",
              ),
            );
          return;
        } finally {
          if (revision === photoRevision.current) setRecognizing(false);
        }
      } else setCrop({ image: c, field: k });
      if (revision === photoRevision.current) E("");
    } catch {
      if (revision !== photoRevision.current) return;
      E(t("Файл оқылмады", "Не удалось обработать файл"));
    }
  }
  const fields: [keyof Book, string][] = [
    ["title", t("Атауы", "Название")],
    ["author", t("Автор", "Автор")],
    ["isbn", "ISBN"],
    ["pages", t("Бет саны", "Страниц")],
    ["publisher", t("Баспа", "Издательство")],
    ["year", t("Жыл", "Год")],
    ["series", t("Серия", "Серия")],
    ["language", t("Тіл", "Язык")],
    ["translator", t("Аудармашы", "Переводчик")],
    ["genre", t("Жанр", "Жанр")],
    ["collection", t("Жинақтар (үтір арқылы)", "Коллекции через запятую")],
  ];
  useBookDraft(() => {
    const textFields: typeof fields = [
      ...fields,
      ...copyKeys.map((key): [keyof Book, string] => [
        key,
        t(...copyLabels[key]),
      ]),
      ["summary", t("Аннотация", "Аннотация")],
      ["passport", t("Жеке жазбалар", "Личные заметки")],
    ];
    if (!textFields.some(([key]) => b[key] !== book[key])) return "";
    return textFields
      .filter(([key]) => b[key] || b[key] !== book[key])
      .map(([key, label]) => [label, b[key] ?? ""].join("\n"))
      .join("\n\n");
  });
  return (
    <Dialog close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const v = schema.parse(b);
            await save({
              ...v,
              current: v.pages ? Math.min(v.current, v.pages) : v.current,
            });
            close();
          } catch {
            E(t("Сақталмады", "Не удалось сохранить"));
          }
        }}
      >
        <h2>{t("Кітап", "Книга")}</h2>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              E("");
              C(!camera);
            }}
          >
            <ScanLine />{" "}
            {camera ? t("Камераны тоқтату", "Остановить камеру") : "ISBN"}
          </button>
        </div>
        <EditionPicker book={b} patch={patch} t={t} />
        {camera && <video ref={video} muted playsInline />}
        {err && <p role="alert">{err}</p>}
        <div className="fields">
          {fields.map(([k, title]) => (
            <label key={k}>
              {title}
              <input
                type={k === "pages" ? "number" : "text"}
                min={0}
                required={k === "title"}
                value={String(b[k])}
                onChange={(e) =>
                  patch({
                    [k]: k === "pages" ? +e.target.value : e.target.value,
                  })
                }
              />
            </label>
          ))}
        </div>
        <div className="actions">
          {(["cover", "spine", "summary", "isbn"] as const).map((k, i) => (
            <label className="outline file" key={k}>
              <Camera />
              {
                [
                  t("Мұқаба", "Обложка"),
                  t("Түбі", "Корешок"),
                  "OCR",
                  t("Фотодан ISBN", "ISBN из фото"),
                ][i]
              }
              <input
                type="file"
                accept="image/png,image/webp,image/jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) photo(f, k);
                }}
              />
            </label>
          ))}
        </div>
        <small>
          {t(
            "OCR алғаш іске қосылғанда тілдік модельдерді жүктейді. Фото құрылғыда өңделеді.",
            "При первом запуске OCR загружает языковые модели. Фото обрабатывается на устройстве.",
          )}
        </small>
        {recognizing && (
          <div role="status">
            OCR…{" "}
            <button type="button" onClick={() => recognition.current?.abort()}>
              {t("Тоқтату", "Отменить распознавание")}
            </button>
          </div>
        )}
        {recognized !== null && (
          <Dialog close={() => setRecognized(null)}>
            <label>
              {t("Танылған мәтін", "Распознанный текст")}
              <textarea
                rows={10}
                value={recognized}
                onChange={(event) => setRecognized(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={!recognized.trim() || recognized.length > 30000}
              onClick={() => {
                patch({ summary: recognized.trim() });
                setRecognized(null);
              }}
            >
              {b.summary
                ? t("Аннотацияны ауыстыру", "Заменить аннотацию")
                : t("Аннотацияны қосу", "Добавить аннотацию")}
            </button>
          </Dialog>
        )}
        {crop && (
          <Dialog close={() => setCrop(null)}>
            <PhotoCrop
              image={crop.image}
              t={t}
              close={() => setCrop(null)}
              apply={(url) => {
                patch({ [crop.field]: url });
                setCrop(null);
              }}
            />
          </Dialog>
        )}
        {b.cover && <img height="110" alt="" src={b.cover} />}
        {b.spine && <img height="110" alt="" src={b.spine} />}
        <label>
          {t("Аннотация", "Аннотация")}
          <textarea
            value={b.summary}
            onChange={(e) => patch({ summary: e.target.value })}
          />
        </label>
        <details className="copy-editor">
          <summary>{t("Кітап паспорты", "Паспорт экземпляра")}</summary>
          <small>
            {t(
              "Жеке деректер ZIP көшірмесінде сақталады.",
              "Личные данные входят в резервную копию ZIP.",
            )}
          </small>
          <div className="fields">
            {copyKeys.map((key) => (
              <label key={key}>
                {t(...copyLabels[key])}
                <input
                  type={key === "purchasedOn" ? "date" : "text"}
                  inputMode={key === "purchasePrice" ? "decimal" : undefined}
                  placeholder={
                    key === "currency"
                      ? "KZT"
                      : key === "purchasePrice"
                        ? "2500,00"
                        : undefined
                  }
                  pattern={
                    key === "purchasePrice"
                      ? "[0-9]{1,12}([.,][0-9]{1,3})?"
                      : undefined
                  }
                  maxLength={
                    key === "currency"
                      ? 12
                      : key === "inscription"
                        ? 30000
                        : key === "binding" || key === "dimensions"
                          ? 200
                          : 500
                  }
                  value={b[key] ?? ""}
                  onInvalid={(e) => {
                    const panel = e.currentTarget.closest("details");
                    if (panel) panel.open = true;
                  }}
                  onChange={(e) =>
                    patch({ [key]: e.target.value || undefined })
                  }
                />
              </label>
            ))}
          </div>
          <label>
            {t("Жеке жазбалар", "Личные заметки")}
            <textarea
              value={b.passport}
              onChange={(e) => patch({ passport: e.target.value })}
            />
          </label>
        </details>
        <button className="primary">{t("Сақтау", "Сохранить")}</button>
      </form>
    </Dialog>
  );
}
function Details({
  book,
  books,
  open,
  t,
  save,
  edit,
  remove,
  close,
}: {
  book: Book;
  books: Book[];
  open: (id: string) => void;
  t: T;
  save: (before: Book, after: Book) => Promise<void>;
  edit: () => void;
  remove: () => void;
  close: () => void;
}) {
  const [b, S] = useState(book),
    [err, E] = useState<"stale" | "storage" | null>(null);
  const saved = useRef(book);
  const pending = useRef<Book | null>(null);
  const writing = useRef(false);
  const closeAfterSave = useRef(false);
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [invalidPage, setInvalidPage] = useState(false);
  const pageLimit = b.pages || 1000000;
  useLayoutEffect(
    () => () => {
      closeAfterSave.current = false;
    },
    [],
  );
  const quoteForm = useRef<HTMLFormElement>(null);
  useBookDraft(() => {
    const parts: string[] = [];
    for (const [key, label] of [
      ["reflection", t("Кітаптан алған әсерім", "Мои впечатления")],
      ["loan", t("Кімге берілді", "Выдача книги")],
      ["due", t("Қайтару күні", "Дата возврата")],
      ["current", t("Бет", "Страница")],
      ["status", t("Оқу күйі", "Статус чтения")],
      ["cycle", t("Оқылым", "Чтение")],
      ["rating", t("Баға", "Оценка")],
      ["visible", t("Ашық пікір", "Публичный отзыв")],
      ["returns", t("Қайтарылды", "Возвраты")],
    ] as const) {
      if (b[key] !== saved.current[key]) parts.push(label + "\n" + b[key]);
    }
    if (pageDraft !== null && pageDraft !== String(b.current))
      parts.push(t("Бет", "Страница") + "\n" + pageDraft);
    if (b.quotes !== saved.current.quotes)
      parts.push(
        t("Дәйексөздер", "Цитаты") + "\n" + JSON.stringify(b.quotes, null, 2),
      );
    if (quoteForm.current) {
      const form = new FormData(quoteForm.current);
      for (const name of ["quote", "page", "note"]) {
        const value = form.get(name);
        if (value) parts.push(String(value));
      }
    }
    return parts.length ? [b.title, ...parts].join("\n\n") : "";
  });
  const [busy, setBusy] = useState(false);
  async function flush() {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      while (pending.current) {
        const next = pending.current;
        await save(saved.current, next);
        saved.current = next;
        if (pending.current === next) pending.current = null;
        E(null);
      }
      if (closeAfterSave.current) close();
    } catch (error) {
      closeAfterSave.current = false;
      E(
        error instanceof Error && error.message === "stale"
          ? "stale"
          : "storage",
      );
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  const patch = (v: Partial<Book>) => {
    const next = { ...b, ...v };
    S(next);
    pending.current = next;
    void flush();
  };
  function commitPage() {
    if (pageDraft === null) return;
    setPageDraft(null);
    if (!pageDraft) return;
    const page = Number(pageDraft);
    if (!Number.isInteger(page) || page < 0 || page > pageLimit) {
      setInvalidPage(true);
      return;
    }
    if (page !== b.current)
      patch(
        progress(b, page, b.pages && page === b.pages ? "read" : "reading"),
      );
  }
  function requestClose() {
    commitPage();
    if (writing.current) {
      closeAfterSave.current = true;
    } else if (
      !pending.current ||
      confirm(
        t(
          "Сақталмаған өзгерістерді жоғалтып, жабу керек пе?",
          "Закрыть и потерять несохранённые изменения?",
        ),
      )
    )
      close();
  }
  return (
    <Dialog close={requestClose}>
      <div className="detail">
        <div>
          <Cover b={b} />
          <button disabled={busy || !!err} onClick={edit}>
            {t("Өңдеу", "Изменить")}
          </button>
          <button disabled={busy || !!err} className="danger" onClick={remove}>
            {t("Жою", "Удалить")}
          </button>
        </div>
        <div>
          <h2>{b.title}</h2>
          <h3>{b.author}</h3>
          <dl className="book-facts">
            {[
              [t("Баспа", "Издательство"), b.publisher],
              [t("Жыл", "Год"), b.year],
              [t("Тіл", "Язык"), b.language],
              ["Серия", b.series],
              ["Жанр", b.genre],
              [t("Аудармашы", "Переводчик"), b.translator],
              ["ISBN", b.isbn],
              [t("Бет саны", "Страниц"), b.pages || ""],
            ].map(([label, value]) =>
              value ? (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
          <p>{b.summary || t("Аннотация жоқ", "Нет аннотации")}</p>
          {b.source && (
            <small>
              {t("Дереккөз", "Источник")} · {b.source}
            </small>
          )}
          <RelatedBooks
            current={b}
            books={books}
            open={open}
            disabled={busy || !!err}
            t={t}
          />
          <details className="copy-details">
            <summary>{t("Кітап паспорты", "Паспорт экземпляра")}</summary>
            {!b.passport && !copyKeys.some((key) => b[key]) && (
              <p>
                {t(
                  "Паспортты толтыру үшін «Өңдеу» батырмасын басыңыз.",
                  "Нажмите «Изменить», чтобы заполнить паспорт.",
                )}
              </p>
            )}
            <dl className="book-facts">
              {copyKeys.map(
                (key) =>
                  b[key] && (
                    <div key={key}>
                      <dt>{t(...copyLabels[key])}</dt>
                      <dd>{b[key]}</dd>
                    </div>
                  ),
              )}
            </dl>
            {b.passport && <p>{b.passport}</p>}
          </details>
          {err && (
            <div role="alert">
              <p>
                {err === "stale"
                  ? t(
                      "Кітап басқа терезеде өзгерді. Нобайды жүктеп, бетті жаңартыңыз.",
                      "Книга изменена в другой вкладке. Скачайте черновик и обновите страницу.",
                    )
                  : t(
                      "Сақталмады. Өзгерістер осы терезеде қалды.",
                      "Не сохранено. Изменения остались в этом окне.",
                    )}
              </p>
              {err !== "stale" && (
                <button disabled={busy} onClick={() => void flush()}>
                  {t("Қайта сақтау", "Повторить сохранение")}
                </button>
              )}
              <button
                onClick={() =>
                  download(
                    "KitapSore-draft.txt",
                    bookDraft() || b.title,
                    "text/plain;charset=utf-8",
                  )
                }
              >
                {t("Нобайды жүктеу", "Скачать черновик")}
              </button>
            </div>
          )}
          <div className="actions">
            <select
              aria-label={t("Оқу күйі", "Статус чтения")}
              value={b.status}
              onChange={(e) =>
                patch(progress(b, b.current, e.target.value as Book["status"]))
              }
            >
              {["unread", "reading", "read", "wish"].map((s, i) => (
                <option key={s} value={s}>
                  {
                    [
                      t("Оқылмаған", "Не прочитано"),
                      t("Оқып жүрмін", "Читаю"),
                      t("Оқылды", "Прочитано"),
                      t("Қалаулар", "Желаемое"),
                    ][i]
                  }
                </option>
              ))}
            </select>
            {b.status === "read" && (
              <button
                onClick={() =>
                  patch(progress({ ...b, cycle: b.cycle + 1 }, 0, "reading"))
                }
              >
                {t("Қайта оқу", "Перечитать")}
              </button>
            )}
          </div>
          <label>
            {t("Бет", "Страница")} / {b.pages || "—"}{" "}
            {b.pages
              ? " · " + Math.round((b.current / b.pages) * 100) + "%"
              : ""}
            <input
              type="number"
              min="0"
              max={pageLimit}
              value={pageDraft ?? b.current}
              onChange={(e) => {
                setInvalidPage(false);
                setPageDraft(e.target.value);
              }}
              onBlur={commitPage}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            />
          </label>
          {invalidPage && (
            <p role="alert">
              {t(
                "Бет сақталмады. Бүтін сан енгізіңіз",
                "Страница не сохранена. Введите целое число",
              )}{" "}
              (0–{pageLimit}).
            </p>
          )}
          <ReadingLog events={b.events} t={t} />
          <label>
            {t("Кітаптан алған әсерім", "Мои впечатления")}
            <textarea
              value={b.reflection}
              onChange={(e) => patch({ reflection: e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={b.visible}
              onChange={(e) => patch({ visible: e.target.checked })}
            />
            {t("Ашық пікір", "Публичный отзыв")}
          </label>
          <label>
            {t("Баға", "Оценка")}
            <select
              value={b.rating}
              onChange={(e) => patch({ rating: +e.target.value })}
            >
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n || "—"}
                </option>
              ))}
            </select>
          </label>
          <h3>{t("Дәйексөздер", "Цитаты")}</h3>
          {b.quotes.map((q, i) => (
            <div key={i}>
              {q.body} · {q.page}
              <p>{q.note}</p>
              <button onClick={() => navigator.clipboard.writeText(q.body)}>
                {t("Көшіру", "Копировать")}
              </button>
              <button
                onClick={() =>
                  patch({ quotes: b.quotes.filter((_, j) => j !== i) })
                }
              >
                ×
              </button>
            </div>
          ))}
          <form
            ref={quoteForm}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              patch({
                quotes: [
                  ...b.quotes,
                  {
                    body: String(data.get("quote")),
                    page: String(data.get("page")),
                    note: String(data.get("note")),
                    visible: data.has("visible"),
                    date: new Date().toISOString(),
                  },
                ],
              });
              e.currentTarget.reset();
            }}
          >
            <textarea
              required
              name="quote"
              placeholder={t("Дәйексөз", "Цитата")}
            />
            <input name="page" placeholder={t("Бет", "Страница")} />
            <input
              name="note"
              placeholder={t("Жеке жазба", "Личная заметка")}
            />
            <label>
              <input name="visible" type="checkbox" />
              {t("Ашық", "Публичная")}
            </label>
            <button className="outline">
              <Plus />
              {t("Қосу", "Добавить")}
            </button>
          </form>
          <details>
            <summary>{t("Кімге берілді", "Выдача книги")}</summary>
            <input
              value={b.loan}
              onChange={(e) => patch({ loan: e.target.value })}
            />
            <input
              type="date"
              value={b.due}
              onChange={(e) => patch({ due: e.target.value })}
            />
            <button
              disabled={!b.loan}
              onClick={() =>
                patch({
                  loan: "",
                  due: "",
                  returns:
                    b.returns +
                    " " +
                    b.loan +
                    " " +
                    new Date().toLocaleDateString(),
                })
              }
            >
              {t("Қайтарылды", "Вернули")}
            </button>
            <p>{b.returns}</p>
          </details>
        </div>
      </div>
    </Dialog>
  );
}
function Cover({ b }: { b: Book }) {
  return b.cover ? (
    <img draggable={false} className="cover" src={b.cover} alt={b.title} />
  ) : (
    <span className="cover blank">
      <BookOpen />
      {b.title}
      <small>{b.author}</small>
    </span>
  );
}
function Stats({ books, t, owner }: Props & { owner: string }) {
  const now = new Date(),
    y = now.getFullYear(),
    m = now.getMonth(),
    key = "goal:" + owner + ":" + y;
  const [goal, G] = useState(localStorage[key] || "");
  return (
    <section>
      <div className="metrics">
        {[
          new Date(y, m, now.getDate() - ((now.getDay() + 6) % 7)),
          new Date(y, m, 1),
          new Date(y, 0, 1),
        ].map((start, i) => {
          const value = statistics(books, start, new Date(+now + 1));
          return (
            <div key={i}>
              <small>
                {[t("Апта", "Неделя"), t("Ай", "Месяц"), t("Жыл", "Год")][i]}
              </small>
              <b>
                {value.completed} · {value.pages}
              </b>
              <small>{t("Кітап · бет", "Книги · страницы")}</small>
            </div>
          );
        })}
      </div>
      <label>
        {t("Жылдық мақсат", "Цель на год")}
        <input
          type="number"
          min={0}
          value={goal}
          onChange={(e) => {
            G(e.target.value);
            localStorage[key] = e.target.value;
          }}
        />
      </label>
      <p>
        {t(
          "Әр оқу цикліндегі жаңа беттер ғана есептеледі.",
          "В каждом цикле учитываются только страницы сверх достигнутого ранее максимума.",
        )}
      </p>
    </section>
  );
}
export function Library({
  books,
  t,
  path,
  owner,
  reload,
  saveBook: save,
  onShare,
}: Props & {
  owner: string;
  path: string;
  reload: () => Promise<void>;
  saveBook: (before: Book | null, after: Book | null) => Promise<void>;
  onShare: () => void;
}) {
  const [q, Q] = useState(""),
    [filters, setFilters] = useState<ShelfFilter[]>([]),
    [sort, Z] = useState("order"),
    [edit, A] = useState<Book | null>(null),
    [undo, U] = useState<Book | null>(null),
    [spines, V] = useState(localStorage["ms-view"] !== "covers"),
    [single, Y] = useState(localStorage.single === "1"),
    [err, E] = useState("");
  const [selected, selectBook] = useState<string | null>(null);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [moving, setMoving] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [authorsOpen, setAuthorsOpen] = useState(false);
  const [savingCollection, setSavingCollection] = useState(false);
  const [openBook, setOpenBook] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [width, Width] = useState(0);
  const resizingFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      resizingFocus.current =
        ref.current?.querySelector<HTMLButtonElement>(".book:focus")?.dataset
          .bookId ?? null;
      Width(entry.contentRect.width);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [path]);
  const [page, id] = path.split("/"),
    active = books.find((b) => b.id === id);
  const route = (id?: string) => {
    location.hash = page + (id ? "/" + id : "");
  };
  const hasShelf = page === "library" || page === "wish";
  const query = q.trim();
  const search = bookSearch(query);
  const changeFilters = React.useCallback((items: ShelfFilter[]) => {
    setMoving(false);
    selectBook(null);
    setFilters(items);
  }, []);
  const filtered = filters.length > 0;
  const matches = matchFilters(filters);
  const rows = books
    .filter(
      (b) =>
        (page === "wish") === (b.status === "wish") &&
        (!filtered || matches(b)) &&
        search(b),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title)
        : sort === "author"
          ? a.author.localeCompare(b.author)
          : sort === "date"
            ? b.added - a.added
            : sort === "progress"
              ? b.current / (b.pages || 1) - a.current / (a.pages || 1)
              : a.order - b.order,
    );
  const pendingFocus = useRef<string | null>(null);
  function focusBook(id: string | null) {
    if (!id) return;
    const button = ref.current?.querySelector<HTMLButtonElement>(
      `.book[data-book-id="${CSS.escape(id)}"]`,
    );
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  useLayoutEffect(() => {
    focusBook(pendingFocus.current);
    pendingFocus.current = null;
  }, [books]);
  useLayoutEffect(() => {
    if (
      document.activeElement === document.body ||
      document.activeElement?.matches(".book")
    )
      focusBook(resizingFocus.current);
    resizingFocus.current = null;
  }, [width]);
  const move = async (i: number, j: number) => {
    if (i < 0 || i === j || j < 0 || j >= rows.length) return;
    const order = rows.map((b) => b.order),
      arr = [...rows];
    arr.splice(j, 0, ...arr.splice(i, 1));
    try {
      await saveOrder(db, owner, arr, order);
      pendingFocus.current = rows[i].id;
      await reload();
    } catch {
      pendingFocus.current = null;
      E(t("Рет сақталмады", "Не удалось сохранить порядок"));
    }
  };
  function reveal(button: HTMLButtonElement, b: Book) {
    if (!spines || moving) return;
    setOpenBook(b.id);
    if (single)
      requestAnimationFrame(() => {
        if (
          button.matches(":focus-visible,:hover") &&
          matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          button.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
  }

  const height = (b: Book) => 192 + (b.title.length % 6) * 8;
  const spineWidth = (b: Book) =>
    Math.round(
      b.spine && ratios[b.id]
        ? Math.min(82, Math.max(18, height(b) * ratios[b.id]))
        : Math.min(61, 26 + b.pages / 17),
    );

  let used = 0;
  const lines: { b: Book; i: number }[][] = [[]];
  rows.forEach((b, i) => {
    const size = spineWidth(b) + 3;
    if (spines && !single && width && used && used + size > width - 160) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1)!.push({ b, i });
    used += size;
  });
  return (
    <main className="wrap" ref={ref}>
      <div className="row">
        <h1>
          {page === "wish"
            ? t("Қалаулар", "Желания")
            : page === "quotes"
              ? t("Дәйексөздер", "Цитаты")
              : page === "history"
                ? t("Оқу тарихы", "История чтения")
                : t("Менің сөрем", "Моя полка")}
        </h1>
        <div className="actions">
          <button aria-label="Share" onClick={onShare}>
            <Share2 />
          </button>
          {page === "library" && books.length > 0 && (
            <button onClick={() => setAuthorsOpen(true)}>
              {t("Авторлар", "Авторы")}
            </button>
          )}
          {hasShelf && books.length > 0 && (
            <button onClick={() => setCollectionsOpen(true)}>
              {t("Жинақтар", "Коллекции")}
            </button>
          )}
          <button
            className="primary"
            onClick={() =>
              A({
                ...schema.parse({
                  id: crypto.randomUUID(),
                  title: "_",
                  status: page === "wish" ? "wish" : "unread",
                }),
                title: "",
              })
            }
          >
            <Plus />
            {t("Кітап қосу", "Добавить книгу")}
          </button>
        </div>
      </div>
      <div className="actions bar">
        <input
          type="search"
          placeholder={t("Іздеу", "Поиск")}
          value={q}
          onChange={(e) => {
            setMoving(false);
            Q(e.target.value);
          }}
        />
        <ShelfFilterPicker
          books={books}
          wish={page === "wish"}
          selected={filters}
          t={t}
          change={changeFilters}
        />
        <select
          value={sort}
          aria-label={t("Сұрыптау", "Сортировка")}
          onChange={(e) => {
            setMoving(false);
            Z(e.target.value);
          }}
        >
          {["order", "title", "author", "date", "progress"].map((s, i) => (
            <option key={s} value={s}>
              {
                [
                  t("Қолмен", "Вручную"),
                  t("Атауы", "Название"),
                  "Автор",
                  t("Күні", "Дата"),
                  t("Барысы", "Прогресс"),
                ][i]
              }
            </option>
          ))}
        </select>
        {hasShelf && (
          <>
            <button
              aria-label={
                spines
                  ? t("Мұқабаларды көрсету", "Показать обложки")
                  : t("Кітап түптерін көрсету", "Показать корешки")
              }
              onClick={() => {
                localStorage["ms-view"] = spines ? "covers" : "spines";
                V(!spines);
              }}
            >
              {spines ? <LayoutGrid /> : <LibraryBig />}
              {spines
                ? t("Мұқабалар", "Обложки")
                : t("Кітап түптері", "Корешки")}
            </button>
            {spines && (
              <button
                onClick={() => {
                  localStorage.single = single ? "0" : "1";
                  Y(!single);
                }}
              >
                {single
                  ? t("Көп қатар", "Несколько рядов")
                  : t("Бір қатар", "Один ряд")}
              </button>
            )}
            {sort === "order" && !query && !filtered && rows.length > 1 && (
              <button
                aria-pressed={moving}
                onClick={() => {
                  setOpenBook(null);
                  selectBook(null);
                  setMoving(!moving);
                }}
              >
                <GripVertical />
                {moving
                  ? t("Дайын", "Готово")
                  : t("Ретін өзгерту", "Изменить порядок")}
              </button>
            )}
          </>
        )}
        {(query || filtered) && (
          <button
            onClick={() => {
              Q("");
              setFilters([]);
            }}
          >
            <X />
            {t("Сүзгілерді тазарту", "Сбросить фильтры")}
          </button>
        )}
      </div>
      {authorsOpen && (
        <Dialog close={() => setAuthorsOpen(false)}>
          <AuthorCatalog
            books={books}
            t={t}
            choose={(name) => {
              Q("");
              changeFilters([{ field: "author", value: name }]);
              setAuthorsOpen(false);
            }}
          />
        </Dialog>
      )}
      {collectionsOpen && (
        <Dialog
          close={() => {
            if (!savingCollection) setCollectionsOpen(false);
          }}
        >
          <CollectionEditor
            owner={owner}
            books={books}
            t={t}
            busy={savingCollection}
            setBusy={setSavingCollection}
            saved={async (original, name) => {
              await reload();
              changeFilters(
                filters.flatMap((item) => {
                  if (item.field !== "collection" || item.value !== original)
                    return [item];
                  return name ? [{ ...item, value: name }] : [];
                }),
              );
              setCollectionsOpen(false);
            }}
          />
        </Dialog>
      )}
      {moving && (
        <p>
          {t(
            "Кітапты, содан кейін қажетті орынды таңдаңыз. Пернетақтада Alt + ← / → басыңыз.",
            "Перетащите книгу или нажмите на неё, затем на нужное место. С клавиатуры — Alt + ← / →.",
          )}
        </p>
      )}
      {page === "history" && <Stats books={rows} t={t} owner={owner} />}
      {err && <p>{err}</p>}
      {undo && (
        <button
          onClick={() =>
            save(null, undo)
              .then(() => U(null))
              .catch(() =>
                E(t("Қалпына келмеді", "Не удалось восстановить книгу")),
              )
          }
        >
          {t("Қайтару", "Отменить удаление")}
        </button>
      )}
      {!rows.length && (
        <p>
          {query || filtered
            ? t("Ештеңе табылмады", "Ничего не найдено")
            : t("Кітаптар жоқ", "Книг пока нет")}
        </p>
      )}
      {page === "quotes" &&
        rows.length > 0 &&
        !rows.some((b) => b.quotes.length) && (
          <p>{t("Дәйексөздер жоқ", "Цитат пока нет")}</p>
        )}
      {page === "quotes"
        ? rows.flatMap((b) =>
            b.quotes.map((q, i) => (
              <blockquote key={b.id + i} onClick={() => route(b.id)}>
                {q.body} — {b.title}
              </blockquote>
            )),
          )
        : page === "history"
          ? rows
              .flatMap((b) => b.events.map((e) => ({ ...e, title: b.title })))
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((e, i) => (
                <p key={i}>
                  {new Date(e.date).toLocaleString()} · {e.title} · {e.page}
                </p>
              ))
          : lines.map((line, index) => (
              <div
                key={index}
                className={
                  "shelf " +
                  (spines ? "spines " : "grid ") +
                  (single && spines ? "single" : "")
                }
              >
                {line.map(({ b, i }) => (
                  <button
                    className={
                      "book" +
                      (openBook === b.id && spines && !moving
                        ? " revealed"
                        : "")
                    }
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse") reveal(e.currentTarget, b);
                    }}
                    onPointerLeave={() =>
                      setOpenBook((old) => (old === b.id ? null : old))
                    }
                    onFocus={(e) => {
                      if (e.currentTarget.matches(":focus-visible"))
                        reveal(e.currentTarget, b);
                    }}
                    onBlur={() => setOpenBook(null)}
                    onTransitionEnd={(e) => {
                      if (
                        single &&
                        openBook === b.id &&
                        e.propertyName === "width"
                      )
                        e.currentTarget.scrollIntoView({
                          block: "nearest",
                          inline: "nearest",
                        });
                    }}
                    aria-label={b.title}
                    data-book-id={b.id}
                    key={b.id}
                    aria-pressed={moving ? selected === b.id : undefined}
                    draggable={moving}
                    onDragStart={(e) =>
                      e.dataTransfer.setData(
                        "application/x-kitapsore-book",
                        b.id,
                      )
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const src = e.dataTransfer.getData(
                        "application/x-kitapsore-book",
                      );
                      if (moving && src)
                        move(
                          rows.findIndex((x) => x.id === src),
                          i,
                        );
                    }}
                    onKeyDown={(e) => {
                      if (
                        sort === "order" &&
                        !query &&
                        !filtered &&
                        e.altKey &&
                        ["ArrowLeft", "ArrowRight"].includes(e.key)
                      ) {
                        e.preventDefault();
                        move(i, i + (e.key === "ArrowRight" ? 1 : -1));
                      }
                    }}
                    style={
                      {
                        "--w": spineWidth(b) + "px",
                        "--h": height(b) + "px",
                      } as React.CSSProperties
                    }
                    onClick={() => {
                      if (!moving) route(b.id);
                      else if (selected) {
                        void move(
                          rows.findIndex((x) => x.id === selected),
                          i,
                        );
                        selectBook(null);
                      } else selectBook(b.id);
                    }}
                  >
                    {spines && (
                      <span className="spine">
                        {b.spine ? (
                          <img
                            draggable={false}
                            alt=""
                            src={b.spine}
                            onLoad={(e) => {
                              const img = e.currentTarget;
                              const ratio =
                                img.naturalWidth / img.naturalHeight;
                              setRatios((prev) =>
                                prev[b.id] === ratio
                                  ? prev
                                  : { ...prev, [b.id]: ratio },
                              );
                            }}
                          />
                        ) : (
                          b.title
                        )}
                      </span>
                    )}
                    <Cover b={b} />
                  </button>
                ))}
              </div>
            ))}
      {edit ? (
        <Editor
          book={edit}
          t={t}
          close={() => A(null)}
          save={async (b) => {
            if (
              b.isbn &&
              books.some((x) => x.id !== b.id && x.isbn === b.isbn) &&
              !confirm(t("Тағы бір дана?", "Добавить ещё один экземпляр?"))
            )
              throw Error();
            await save(active?.id === edit.id ? edit : null, b);
          }}
        />
      ) : (
        active && (
          <Details
            key={active.id}
            book={active}
            books={books}
            open={route}
            t={t}
            save={save}
            edit={() => A(active)}
            close={() => route()}
            remove={async () => {
              if (confirm(t("Жою керек пе?", "Удалить книгу?"))) {
                try {
                  await save(active, null);
                  U(active);
                  route();
                } catch {
                  E("IndexedDB");
                }
              }
            }}
          />
        )
      )}
    </main>
  );
}
