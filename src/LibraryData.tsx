import { useState, useEffect, useRef } from "react";
import { Download, Upload, Share2, X, Undo2, FileArchive } from "lucide-react";
import {
  backup,
  list,
  readFile,
  restore,
  db,
  undoImport,
  type Book,
} from "./store";
import { Dialog } from "./library";
import type { T } from "./main";

export function LibraryData({
  owner,
  books,
  t,
  reload,
  share,
}: {
  owner: string;
  books: Book[];
  t: T;
  reload: () => Promise<void>;
  share: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Book[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previous, setPrevious] = useState(false);
  const [source, setSource] = useState("");
  const [excluded, setExcluded] = useState(0);
  const [limit, setLimit] = useState(20);
  const ids = new Set(books.map((b) => b.id));
  const fresh = pending?.filter((b) => !ids.has(b.id)).length || 0;
  const checkUndo = async () =>
    setPrevious(Boolean(await db.previous.where(":id").equals(owner).count()));
  useEffect(() => {
    void checkUndo();
  }, [owner]);
  async function perform(fn: () => Promise<void>, reading = false) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      const reason = e instanceof Error ? e.message : "";
      setError(
        reason === "limit"
          ? t(
              "Файл тым үлкен. ZIP 100 МБ дейін.",
              "Файл слишком большой. Лимит ZIP — 100 МБ.",
            )
          : reason === "duplicates"
            ? t(
                "Файлда қайталанатын ID бар.",
                "В файле повторяются идентификаторы книг. Проверьте копию.",
              )
            : reading
              ? t(
                  "Файл оқылмады. KitapSöre ZIP немесе ескі JSON таңдаңыз. Сөре өзгерген жоқ.",
                  "Не удалось прочитать файл. Выберите ZIP из KitapSöre или старый JSON. Полка не изменилась.",
                )
              : t(
                  "Әрекет орындалмады. Бос орынды тексеріңіз.",
                  "Не удалось завершить операцию. Проверьте свободное место.",
                ),
      );
    } finally {
      setBusy(false);
    }
  }
  function preview(name: string, rows: Book[], legacy = false) {
    const included = legacy
      ? rows.filter((b) => !/^demo\d+$/.test(b.id))
      : rows;
    setSource(name);
    setExcluded(rows.length - included.length);
    setLimit(20);
    setPending(included);
  }
  async function apply(replace: boolean) {
    if (!pending?.length) return;
    if (
      replace &&
      !confirm(
        t(
          "Қазіргі сөре толығымен ауыстырылады. Жалғастыру керек пе?",
          "Заменить всю полку выбранными книгами? Предыдущая версия сохранится в этом браузере до следующей замены.",
        ),
      )
    )
      return;
    const count = await restore(owner, pending, replace);
    setPending(null);
    await reload();
    await checkUndo();
    setNotice(
      count
        ? t("Қосылған кітап саны: " + count, "Добавлено книг: " + count)
        : t("Барлық кітап сөреде бар", "Все книги уже на полке"),
    );
  }
  const status = error ? <p role="alert">{error}</p> : null;
  return (
    <section className="library-data">
      <h2>{t("Кітапхана деректері", "Данные библиотеки")}</h2>
      <p>
        {t(
          "Кітаптар осы браузерде сақталады. Деректерді тазаламас бұрын көшірмесін жүктеп алыңыз.",
          "Книги хранятся в этом браузере. Перед очисткой данных скачайте копию.",
        )}
      </p>
      <div className="data-tools">
        <button
          disabled={busy}
          onClick={() =>
            perform(async () => {
              backup(await list(owner));
              setNotice(
                t(
                  "ZIP жүктеулерін тексеріңіз.",
                  "Проверьте ZIP в загрузках браузера.",
                ),
              );
            })
          }
        >
          <Download />
          <span>
            {t("Көшірмені жүктеп алу", "Скачать резервную копию")}
            <small>
              {t(
                "Кітаптар, суреттер және жеке жазбалар · ZIP",
                "Книги, фото и личные записи · ZIP",
              )}
            </small>
          </span>
        </button>
        <button disabled={busy} onClick={() => input.current?.click()}>
          <Upload />
          <span>
            {t("Файлдан кітап қосу", "Импортировать книги")}
            <small>
              {t("ZIP немесе JSON файлын таңдау", "Выбрать файл ZIP или JSON")}
            </small>
          </span>
        </button>
        <input
          hidden
          ref={input}
          type="file"
          accept=".zip,.json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              void perform(
                async () =>
                  preview(f.name, await readFile(f), !/\.zip$/i.test(f.name)),
                true,
              );
          }}
        />
        <button onClick={share}>
          <Share2 />
          <span>
            {t("Сөремен бөлісу", "Поделиться полкой")}
            <small>
              {t("Таңдалған кітаптар · HTML", "Только выбранные книги · HTML")}
            </small>
          </span>
        </button>
      </div>
      {!pending && status}
      {notice && (
        <p role="status">
          {notice} <a href="#library">{t("Сөреге өту", "Открыть полку")}</a>
        </p>
      )}
      {previous && (
        <div className="undo-row">
          <button
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  t(
                    "Алдыңғы сөрені қайтару керек пе? Кейінгі өзгерістер жойылады.",
                    "Вернуть полку до замены? Более поздние изменения будут потеряны.",
                  ),
                )
              )
                void perform(async () => {
                  await undoImport(owner);
                  await reload();
                  setPrevious(false);
                  setNotice(
                    t("Сөре қалпына келтірілді", "Полка восстановлена"),
                  );
                });
            }}
          >
            <Undo2 />
            {t("Алдыңғы сөрені қайтару", "Отменить замену полки")}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  t(
                    "Алдыңғы көшірмені жою керек пе?",
                    "Удалить сохранённую предыдущую версию?",
                  ),
                )
              )
                void perform(async () => {
                  await db.previous.delete(owner);
                  setPrevious(false);
                });
            }}
          >
            {t("Көшірмені жою", "Удалить предыдущую копию")}
          </button>
        </div>
      )}
      <a className="sample-link" href="/KitapSore-sample.zip" download>
        <FileArchive />
        {t("Үлгіні жүктеп алу · 12 кітап", "Скачать пример · 12 книг")}
      </a>
      {owner !== "guest" && (
        <button
          disabled={busy}
          onClick={() =>
            perform(async () =>
              preview(t("Қонақ", "Гость"), await list("guest")),
            )
          }
        >
          {t("Қонақ сөресін көшіру", "Скопировать гостевую полку")}
        </button>
      )}
      {pending && (
        <Dialog
          close={() => {
            if (!busy) {
              setPending(null);
              setError("");
            }
          }}
        >
          <h2>{t("Кітаптарды импорттау", "Импорт книг")}</h2>
          <p>{source}</p>
          <p>
            {t("Жаңа кітаптар", "Новых книг")} · {fresh}　
            {t("Сөреде бар", "Уже на полке")} · {pending.length - fresh}
          </p>
          {excluded > 0 && (
            <p>
              {t(
                "Ескі демо кітаптар өткізіліп жіберілді",
                "Пропущены старые демозаписи",
              )}{" "}
              · {excluded}
            </p>
          )}
          {!pending.length && (
            <p>{t("Қосатын кітап жоқ", "Нет книг для импорта")}</p>
          )}
          <div className="incoming-list">
            {pending.slice(0, limit).map((b) => (
              <div key={b.id} className="row">
                <div>
                  <strong>{b.title}</strong>
                  <small>
                    {[b.author, b.publisher].filter(Boolean).join(" · ")}
                  </small>
                </div>
                {ids.has(b.id) && <small>{t("Сөреде бар", "Уже есть")}</small>}
                <button
                  disabled={busy}
                  aria-label={t("Алып тастау ", "Исключить ") + b.title}
                  onClick={() =>
                    setPending(pending.filter((x) => x.id !== b.id))
                  }
                >
                  <X />
                </button>
              </div>
            ))}
            {pending.length > limit && (
              <button onClick={() => setLimit(limit + 50)}>
                {t("Тағы көрсету", "Показать ещё")}
              </button>
            )}
          </div>
          {status}
          <p>
            {t(
              "Қазіргі кітаптар мен жазбалар өзгермейді.",
              "При объединении существующие книги и записи сохранятся.",
            )}
          </p>
          <div className="actions">
            <button
              className="primary"
              disabled={busy || !pending.length}
              onClick={() => perform(() => apply(false))}
            >
              {t("Біріктіру", "Объединить")}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setPending(null);
                setError("");
              }}
            >
              {t("Бас тарту", "Отмена")}
            </button>
          </div>
          {books.length > 0 && (
            <details>
              <summary>
                {t("Сөрені толығымен ауыстыру", "Полностью заменить полку")}
              </summary>
              <p>
                {t(
                  "Алдыңғы нұсқа осы браузерде сақталады.",
                  "Текущая полка будет сохранена для отмены в этом браузере. Предыдущая копия для отмены перезапишется. Для постоянной копии предварительно скачайте ZIP.",
                )}
              </p>
              <button
                className="danger"
                disabled={busy || !pending.length}
                onClick={() => perform(() => apply(true))}
              >
                {t("Сөрені ауыстыру", "Заменить полку")}
              </button>
            </details>
          )}
        </Dialog>
      )}
    </section>
  );
}
