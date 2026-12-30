import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Plus,
  BookOpen,
  Share2,
  ArrowLeft,
  ArrowRight,
  LibraryBig,
  LayoutGrid,
  Search,
  ScanLine,
  Camera,
} from "lucide-react";
import {
  schema,
  db,
  html,
  snapshot,
  download,
  progress,
  isbnOk,
  type Book,
} from "./store";
import { statistics } from "./stats";
import type { T } from "./main";
export function Dialog({
  children,
  close,
}: {
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.currentTarget === e.target) close();
      }}
    >
      <section className="inside">
        <button aria-label="×" className="close" onClick={close}>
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
    [hits, H] = useState<any[]>([]),
    [camera, C] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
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
            if (result && isbnOk(result.getText())) {
              patch({ isbn: result.getText() });
              C(false);
            }
          },
        );
        stop = () => controls.stop();
        if (stopped) stop();
      })
      .catch(() => {
        E(t("Камера қолжетімсіз", "Камера недоступна"));
        C(false);
      });
    return () => {
      stopped = true;
      stop?.();
    };
  }, [camera]);
  async function find() {
    const isbn = b.isbn.replace(/[\s-]/g, "");
    if (isbn && !isbnOk(isbn)) {
      E("ISBN ✕");
      return;
    }
    E("…");
    H([]);
    try {
      const q = isbn ? "isbn:" + isbn : b.title + " " + b.author;
      const url =
        "https://www.googleapis.com/books/v1/volumes?q=" +
        encodeURIComponent(q) +
        "&maxResults=8";
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw Error();
      const hits = (await res.json()).items || [];
      H(hits);
      E(hits.length ? "" : t("Табылмады", "Ничего не найдено"));
    } catch {
      try {
        const url =
          "https://openlibrary.org/search.json?limit=8&fields=key,title,author_name,first_publish_year&q=" +
          encodeURIComponent(isbn ? "isbn:" + isbn : b.title + " " + b.author);
        const response = await fetch(url, {
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw Error();
        const results = (await response.json()).docs.map((d: any) => ({
          id: d.key,
          volumeInfo: { title: d.title, authors: d.author_name },
        }));
        H(results);
        E(
          t(
            "Open Library · Басылымды қолмен тексеріңіз",
            "Open Library · Проверьте издание вручную",
          ),
        );
      } catch {
        E(
          t(
            "Іздеу қолжетімсіз. Қолмен енгізіңіз.",
            "Поиск недоступен. Введите вручную.",
          ),
        );
      }
    }
  }
  async function photo(file: File, k: "cover" | "spine" | "summary") {
    try {
      if (
        file.size > 16e6 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      )
        throw Error();
      const img = await createImageBitmap(file);
      const c = document.createElement("canvas"),
        ratio = Math.min(1, 1600 / Math.max(img.width, img.height));
      c.width = img.width * ratio;
      c.height = img.height * ratio;
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      img.close();
      if (k === "summary") {
        E("OCR…");
        const { createWorker } = await import("tesseract.js");
        const w = await createWorker(["kaz", "rus", "eng"]);
        try {
          patch({ summary: (await w.recognize(c)).data.text });
        } finally {
          await w.terminate();
        }
      } else patch({ [k]: c.toDataURL("image/webp", 0.86) });
      E("");
    } catch {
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
          <button type="button" onClick={find} disabled={!b.title && !b.isbn}>
            <Search /> Google Books
          </button>
          <button type="button" onClick={() => C(!camera)}>
            <ScanLine /> ISBN
          </button>
        </div>
        {camera && <video ref={video} muted playsInline />}
        {err && <p role="alert">{err}</p>}
        {hits.map(({ id, volumeInfo: v }) => (
          <button
            type="button"
            key={id}
            onClick={() => {
              patch({
                title: v.title,
                author: v.authors?.join(", ") || "",
                isbn: v.industryIdentifiers?.[0]?.identifier || b.isbn,
                pages: v.pageCount || 0,
                publisher: v.publisher || "",
                language: v.language || "",
                year: v.publishedDate?.slice(0, 4) || "",
                summary: v.description || "",
                source:
                  (id.startsWith("/") ? "Open Library " : "Google Books ") +
                  id +
                  " " +
                  new Date().toISOString(),
              });
              H([]);
            }}
          >
            {v.title} · {v.publisher} · {v.publishedDate} ·{" "}
            {v.industryIdentifiers?.[0]?.identifier} · {v.pageCount}
          </button>
        ))}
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
          {(["cover", "spine", "summary"] as const).map((k, i) => (
            <label className="outline file" key={k}>
              <Camera />
              {[t("Мұқаба", "Обложка"), t("Түбі", "Корешок"), "OCR"][i]}
              <input
                type="file"
                accept="image/png,image/webp,image/jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) photo(f, k);
                }}
              />
            </label>
          ))}
        </div>
        {b.cover && <img height="110" alt="" src={b.cover} />}
        {b.spine && <img height="110" alt="" src={b.spine} />}
        <label>
          {t("Аннотация", "Аннотация")}
          <textarea
            value={b.summary}
            onChange={(e) => patch({ summary: e.target.value })}
          />
        </label>
        <label>
          {t(
            "Кітап паспорты және жеке жазбалар",
            "Паспорт экземпляра и личные заметки",
          )}
          <textarea
            value={b.passport}
            onChange={(e) => patch({ passport: e.target.value })}
          />
        </label>
        <button className="primary">{t("Сақтау", "Сохранить")}</button>
      </form>
    </Dialog>
  );
}
function Details({
  book,
  t,
  save,
  edit,
  remove,
  close,
}: {
  book: Book;
  t: T;
  save: Save;
  edit: () => void;
  remove: () => void;
  close: () => void;
}) {
  const [b, S] = useState(book),
    [err, E] = useState(false);
  const patch = (v: Partial<Book>) => {
    const next = { ...b, ...v };
    S(next);
    save(next)
      .then(() => E(false))
      .catch(() => E(true));
  };
  return (
    <Dialog close={close}>
      <div className="detail">
        <div>
          <Cover b={b} />
          <button onClick={edit}>{t("Өңдеу", "Изменить")}</button>
          <button className="danger" onClick={remove}>
            {t("Жою", "Удалить")}
          </button>
        </div>
        <div>
          <h2>{b.title}</h2>
          <h3>{b.author}</h3>
          <p>
            {[
              b.publisher,
              b.year,
              b.language,
              b.series,
              b.genre,
              b.translator,
              b.isbn,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p>{b.summary || t("Аннотация жоқ", "Нет аннотации")}</p>
          <small>{b.source}</small>
          {err && <p role="alert">{t("Сақталмады", "Не сохранено")}</p>}
          <div className="actions">
            <select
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
              value={b.current}
              onChange={(e) =>
                patch(
                  progress(
                    b,
                    +e.target.value,
                    b.pages && +e.target.value >= b.pages ? "read" : "reading",
                  ),
                )
              }
            />
          </label>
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
    <img className="cover" src={b.cover} alt={b.title} />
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
  onShare,
}: Props & {
  owner: string;
  path: string;
  reload: () => Promise<void>;
  onShare: () => void;
}) {
  const [q, Q] = useState(""),
    [filter, F] = useState(""),
    [sort, Z] = useState("order"),
    [edit, A] = useState<Book | null>(null),
    [undo, U] = useState<Book | null>(null),
    [spines, V] = useState(localStorage["ms-view"] !== "covers"),
    [single, Y] = useState(localStorage.single === "1"),
    [err, E] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const [width, Width] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) =>
      Width(entry.contentRect.width),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [path]);
  const [page, id] = path.split("/"),
    active = books.find((b) => b.id === id);
  const save = async (b: Book) => {
    await db.books.put({ ...schema.parse(b), owner });
    await reload();
  };
  const route = (id?: string) => {
    location.hash = page + (id ? "/" + id : "");
  };
  const rows = books
    .filter(
      (b) =>
        (page === "wish") === (b.status === "wish") &&
        (!filter ||
          [
            b.status,
            b.author,
            b.publisher,
            b.genre,
            b.language,
            b.series,
            ...b.collection.split(",").map((x) => x.trim()),
          ].includes(filter)) &&
        [
          b.title,
          b.author,
          b.isbn,
          b.publisher,
          b.series,
          ...b.quotes.map((q) => q.body),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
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
  const move = async (i: number, j: number) => {
    if (j < 0 || j >= rows.length) return;
    const order = rows.map((b) => b.order),
      arr = [...rows];
    arr.splice(j, 0, ...arr.splice(i, 1));
    await db.books.bulkPut(
      arr.map((b, i) => ({ ...b, owner, order: order[i] })),
    );
    await reload();
  };
  let used = 0;
  const lines: { b: Book; i: number }[][] = [[]];
  rows.forEach((b, i) => {
    const size = Math.min(64, 26 + b.pages / 15) + 3;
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
          onChange={(e) => Q(e.target.value)}
        />
        <select value={filter} onChange={(e) => F(e.target.value)}>
          <option value="">{t("Барлығы", "Все")}</option>
          {[
            ...new Set(
              books
                .flatMap((b) => [
                  b.author,
                  b.genre,
                  b.publisher,
                  b.language,
                  b.series,
                  ...b.collection.split(",").map((x) => x.trim()),
                ])
                .filter(Boolean),
            ),
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
          <option value="reading">{t("Оқып жүрмін", "Читаю")}</option>
          <option value="read">{t("Оқылды", "Прочитано")}</option>
          <option value="unread">{t("Оқылмаған", "Не прочитано")}</option>
        </select>
        <select value={sort} onChange={(e) => Z(e.target.value)}>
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
        <button
          aria-label="View"
          onClick={() => {
            localStorage["ms-view"] = spines ? "covers" : "spines";
            V(!spines);
          }}
        >
          {spines ? <LayoutGrid /> : <LibraryBig />}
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
      </div>
      {page === "history" && <Stats books={rows} t={t} owner={owner} />}
      {err && <p>{err}</p>}
      {undo && (
        <button onClick={() => save(undo).then(() => U(null))}>
          {t("Қайтару", "Отменить удаление")}
        </button>
      )}
      {!rows.length && <p>{t("Кітаптар жоқ", "Книг пока нет")}</p>}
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
                    className="book"
                    aria-label={b.title}
                    key={b.id}
                    draggable={sort === "order"}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", String(i))
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const idx = Number(e.dataTransfer.getData("text/plain"));
                      if (sort === "order" && rows[idx]) move(idx, i);
                    }}
                    onKeyDown={(e) => {
                      if (
                        sort === "order" &&
                        e.altKey &&
                        ["ArrowLeft", "ArrowRight"].includes(e.key)
                      ) {
                        e.preventDefault();
                        move(i, i + (e.key === "ArrowRight" ? 1 : -1));
                      }
                    }}
                    style={
                      {
                        "--w": Math.min(64, 26 + b.pages / 15) + "px",
                        "--h": 192 + (b.title.length % 6) * 8 + "px",
                      } as React.CSSProperties
                    }
                    onClick={() => route(b.id)}
                  >
                    {spines && (
                      <span className="spine">
                        {b.spine ? <img alt="" src={b.spine} /> : b.title}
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
            await save(b);
          }}
        />
      ) : (
        active && (
          <Details
            key={active.id}
            book={active}
            t={t}
            save={save}
            edit={() => A(active)}
            close={() => route()}
            remove={async () => {
              if (confirm(t("Жою керек пе?", "Удалить книгу?"))) {
                try {
                  await db.books.delete([owner, active.id]);
                  U(active);
                  route();
                  await reload();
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
