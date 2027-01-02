import { useState, useEffect, useRef } from "react";
import { Download, Upload, Share2, X, Undo2, FileArchive } from "lucide-react";
import {
  download,
  list,
  db,
  type Book,
  differences,
  type Choice,
} from "./store";
import { changeLibrary } from "./libraryImport";
import { readBackup, createBackup } from "./backupJob";
import { librarySession } from "./librarySession";
import { Dialog } from "./library";
import { StorageMode } from "./StorageMode";
import { copyLabels } from "./copyFields";
import type { T } from "./main";

const sample = "KitapSore-sample.zip";
const names: Record<keyof Book, readonly [string, string]> = {
  id: ["ID", "ID"],
  title: ["атауы", "название"],
  author: ["автор", "автор"],
  publisher: ["баспа", "издательство"],
  series: ["серия", "серия"],
  language: ["тіл", "язык"],
  genre: ["жанр", "жанр"],
  year: ["жыл", "год"],
  isbn: ["ISBN", "ISBN"],
  translator: ["аудармашы", "переводчик"],
  summary: ["сипаттама", "описание"],
  source: ["дереккөз", "источник"],
  collection: ["жинақ", "коллекция"],
  pages: ["беттер", "страницы"],
  current: ["бет", "прогресс"],
  status: ["күйі", "статус"],
  cover: ["мұқаба", "обложка"],
  spine: ["түп", "корешок"],
  reflection: ["әсерлер", "впечатления"],
  visible: ["көріну", "видимость"],
  rating: ["баға", "оценка"],
  quotes: ["дәйексөздер", "цитаты"],
  events: ["тарих", "история чтения"],
  cycle: ["оқылым", "цикл чтения"],
  passport: ["паспорт", "паспорт"],
  ...copyLabels,
  loan: ["қарыз", "выдача"],
  due: ["мерзім", "срок возврата"],
  returns: ["қайтару", "возвраты"],
  added: ["қосылған күні", "дата добавления"],
  order: ["реті", "порядок"],
};
function fieldName(key: keyof Book, t: T) {
  return t(...names[key]);
}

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
  const [storage, setStorage] = useState(false);
  const [source, setSource] = useState("");
  const [excluded, setExcluded] = useState(0);
  const [limit, setLimit] = useState(20);
  const [snapshot, setSnapshot] = useState<Book[]>([]);
  const [choices, setChoices] = useState(new Map<string, Choice>());
  function closePreview() {
    setPending(null);
    setSnapshot([]);
    setChoices(new Map());
    setError("");
  }
  const local = new Map(snapshot.map((b) => [b.id, b]));
  const conflicts = new Map<string, (keyof Book)[]>();
  let fresh = 0;
  for (const row of pending ?? []) {
    const old = local.get(row.id);
    if (!old) fresh++;
    else {
      const fields = differences(old, row);
      if (fields.length) conflicts.set(row.id, fields);
    }
  }
  const unresolved = [...conflicts.keys()].some((id) => !choices.has(id));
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
      if (e instanceof DOMException && e.name === "AbortError") return;
      const reason = e instanceof Error ? e.message : "";
      if (reason === "access" || reason === "sample" || reason === "worker") {
        setError(
          reason === "access"
            ? t(
                "Браузер файлды аша алмады. Файлды құрылғыға сақтап, қайта таңдаңыз.",
                "Браузер не смог открыть файл. Сохраните его на устройстве и выберите заново.",
              )
            : reason === "sample"
              ? t(
                  "Үлгі жүктелмеді. Байланысты тексеріңіз.",
                  "Не удалось загрузить пример. Проверьте подключение и попробуйте снова.",
                )
              : t(
                  "Өңдеу модулі жүктелмеді. Бетті жаңартыңыз.",
                  "Не удалось загрузить модуль резервных копий. Обновите страницу.",
                ),
        );
        return;
      }
      if (reason === "stale") {
        closePreview();
        setError(
          t(
            "Сөре өзгерді. Файлды қайта таңдаңыз.",
            "Полка изменилась. Импорт отменён. Откройте копию заново.",
          ),
        );
        await reload();
        return;
      }
      setError(
        reason === "integrity"
          ? t(
              "Көшірме тексеруден өтпеді. Сөре өзгерген жоқ.",
              "Копия не прошла проверку целостности. Полка не изменилась.",
            )
          : reason === "limit"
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
    setSnapshot(books);
    setChoices(new Map());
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
          "Сөрені көшірмедегі кітаптармен толық ауыстыру керек пе? Біріктіру үшін таңдалған нұсқалар ескерілмейді. Бұрынғы сөре келесі ауыстыруға дейін сақталады.",
          "Заменить всю полку книгами из копии? Выбор версий для объединения не учитывается. Предыдущая полка сохранится до следующей замены.",
        ),
      )
    )
      return;
    const { added: count, updated } = await changeLibrary(owner, {
      books: pending,
      expected: snapshot,
      choices,
      replace,
    });
    closePreview();
    await reload();
    await checkUndo();
    setNotice(
      updated
        ? t(
            `Қосылды: ${count} · Жаңартылды: ${updated}`,
            `Добавлено книг: ${count} · Обновлено: ${updated}`,
          )
        : count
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
          "Кітаптар осы браузерде сақталады. ZIP көшірмесіне кітап паспорттары, оқу тарихы, дәйексөздер және кімге кітап бергеніңіз кіреді. Профиль фоны, жылдық мақсаттар мен аккаунт кірмейді.",
          "Книги хранятся в этом браузере. ZIP включает паспорта экземпляров, историю чтения, цитаты и сведения о выдаче. Фон профиля, годовые цели и аккаунт в копию не входят.",
        )}
      </p>
      <div className="data-tools">
        <button
          disabled={busy}
          onClick={() =>
            perform(async () => {
              const zip = await createBackup(owner);
              download(
                "KitapSore-" + new Date().toISOString().slice(0, 10) + ".zip",
                zip,
                "application/zip",
              );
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
                  preview(
                    f.name,
                    await readBackup(owner, f, books),
                    !/\.zip$/i.test(f.name),
                  ),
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
                  await changeLibrary(owner, "undo");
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
      <button
        disabled={busy}
        onClick={() =>
          perform(async () => {
            const { signal } = librarySession();
            let blob: Blob;
            try {
              const response = await fetch("/" + sample, { signal });
              if (!response.ok) throw Error("sample");
              blob = await response.blob();
            } catch {
              signal.throwIfAborted();
              throw Error("sample");
            }
            signal.throwIfAborted();
            preview(
              sample,
              await readBackup(owner, new File([blob], sample), books),
            );
          }, true)
        }
      >
        <FileArchive />
        {t("Үлгіні ашу · 12 кітап", "Открыть пример · 12 книг")}
      </button>
      <a className="sample-link" href={"/" + sample} download>
        <Download />
        {t("Үлгіні жүктеп алу · ZIP", "Скачать пример · ZIP")}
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
      <button
        className="outline"
        disabled={busy}
        onClick={() => setStorage(true)}
      >
        {t("Сақтау режимі · v3 / v4", "Режим хранения · v3 / v4")}
      </button>
      {storage && (
        <StorageMode owner={owner} t={t} close={() => setStorage(false)} />
      )}
      {pending && (
        <Dialog
          close={() => {
            if (!busy) closePreview();
          }}
        >
          <h2>{t("Кітаптарды импорттау", "Импорт книг")}</h2>
          <p>{source}</p>
          <p className="import-counts">
            <span>
              {t("Жаңа кітаптар", "Новых книг")} · {fresh}
            </span>
            <span>
              {t("Бірдей", "Совпадают")} ·{" "}
              {pending.length - fresh - conflicts.size}
            </span>
            <span>
              {t("Айырмашылықтар", "Различаются")} · {conflicts.size}
            </span>
          </p>
          {conflicts.size > 0 && (
            <>
              <p>
                {t(
                  "Әр кітаптың бір нұсқасын таңдаңыз. Жазбалар мен көріну параметрлері де ауыстырылады.",
                  "Выберите версию каждой книги. Она заменит запись целиком, включая заметки и настройки видимости.",
                )}
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  setChoices(
                    new Map([...conflicts.keys()].map((id) => [id, "keep"])),
                  )
                }
              >
                {t(
                  "Барлық жергілікті нұсқаларды сақтау",
                  "Оставить все местные версии",
                )}
              </button>
            </>
          )}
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
                  {conflicts.has(b.id) && (
                    <>
                      <small>
                        {t("Сөреде", "На полке")} · {local.get(b.id)?.title}
                      </small>
                      <small>
                        {t("Өзгерістер", "Отличия")} ·{" "}
                        {conflicts
                          .get(b.id)
                          ?.map((key) => fieldName(key, t))
                          .join(", ")}
                      </small>
                      {conflicts.get(b.id)?.includes("reflection") && (
                        <details>
                          <summary>
                            {t("Әсерлерді салыстыру", "Сравнить впечатления")}
                          </summary>
                          <p>
                            {t("Сөреде", "На полке")} ·{" "}
                            {local.get(b.id)?.reflection || "—"}
                          </p>
                          <p>
                            {t("Көшірмеде", "В копии")} · {b.reflection || "—"}
                          </p>
                        </details>
                      )}
                      <select
                        disabled={busy}
                        aria-label={t("Нұсқа", "Версия") + " · " + b.title}
                        value={choices.get(b.id) ?? ""}
                        onChange={(e) =>
                          setChoices(
                            new Map(choices).set(
                              b.id,
                              e.target.value as Choice,
                            ),
                          )
                        }
                      >
                        <option value="" disabled>
                          {t("Нұсқаны таңдаңыз", "Выберите версию")}
                        </option>
                        <option value="keep">
                          {t("Сөредегіні сақтау", "Оставить с полки")}
                        </option>
                        <option value="incoming">
                          {t("Көшірмеден алу", "Взять из копии")}
                        </option>
                      </select>
                    </>
                  )}
                </div>
                {local.has(b.id) && !conflicts.has(b.id) && (
                  <small>{t("Сөреде бар", "Уже есть")}</small>
                )}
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
          {!conflicts.size && (
            <p>
              {t(
                "Қазіргі кітаптар мен жазбалар өзгермейді.",
                "При объединении существующие книги и записи сохранятся.",
              )}
            </p>
          )}
          <div className="actions">
            <button
              className="primary"
              disabled={busy || !pending.length || unresolved}
              onClick={() => perform(() => apply(false))}
            >
              {t("Біріктіру", "Объединить")}
            </button>
            <button disabled={busy} onClick={closePreview}>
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
