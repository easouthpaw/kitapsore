import { useEffect, useMemo, useState } from "react";
import type { Book } from "./book";
import type { T } from "./main";
import { ShelfFilterPicker } from "./ShelfFilterPicker";
import { matchFilters, type ShelfFilter } from "./shelfFilters";
import { bookSearch } from "./shelfSearch";
import { chronology, statistics } from "./stats";

function Goal({
  owner,
  year,
  completed,
  t,
}: {
  owner: string;
  year: number;
  completed: number;
  t: T;
}) {
  const key = "goal:" + owner + ":" + year;
  const [goal, setGoal] = useState(() => localStorage.getItem(key) ?? "");
  const [failed, setFailed] = useState(false);
  const target = Number(goal);
  const valid = Number.isSafeInteger(target) && target >= 0;
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === key) {
        setGoal(e.newValue ?? "");
        setFailed(false);
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  return (
    <div className="reading-goal">
      <label>
        {t("Жылдық мақсат", "Цель на год")} · {year}
        <input
          type="number"
          min={0}
          step={1}
          value={goal}
          aria-invalid={!valid}
          onChange={(e) => {
            const value = e.target.value;
            setGoal(value);
            setFailed(false);
            if (!Number.isSafeInteger(+value) || +value < 0) return;
            try {
              if (value) localStorage.setItem(key, value);
              else localStorage.removeItem(key);
            } catch {
              setFailed(true);
            }
          }}
        />
      </label>
      {!valid ? (
        <p role="alert">
          {t("Теріс емес бүтін сан енгізіңіз.", "Введите целое число от нуля.")}
        </p>
      ) : failed ? (
        <p role="alert">{t("Мақсат сақталмады.", "Цель не сохранена.")}</p>
      ) : (
        target > 0 && (
          <div>
            <strong>
              {t("Оқылды", "Прочитано")} · {completed} / {target}
            </strong>
            <progress
              aria-label={t("Мақсат орындалуы", "Выполнение цели")}
              value={Math.min(completed, target)}
              max={target}
            />
            {completed >= target && (
              <small>{t("Мақсат орындалды", "Цель достигнута")}</small>
            )}
          </div>
        )
      )}
    </div>
  );
}

export function ReadingHistory({
  books,
  owner,
  t,
  open,
}: {
  books: Book[];
  owner: string;
  t: T;
  open: (id: string) => void;
}) {
  const [query, search] = useState("");
  const [filters, filter] = useState<ShelfFilter[]>([]);
  const [from, start] = useState("");
  const [to, end] = useState("");
  const [status, choose] = useState("");
  const [oldest, sort] = useState(false);
  const [limit, show] = useState(40);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const clock = new Date();
    const midnight = new Date(
      clock.getFullYear(),
      clock.getMonth(),
      clock.getDate() + 1,
    );
    const timer = window.setTimeout(refresh, +midnight - +clock);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [now]);
  const totals = useMemo(() => statistics(books, now), [books, now]);
  useEffect(() => {
    setNow(new Date());
  }, [books]);
  const events = useMemo(() => {
    const matches = matchFilters(filters);
    return chronology(
      books.filter(bookSearch(query)).filter(matches),
      from,
      to,
      status,
      oldest,
    );
  }, [books, query, filters, from, to, status, oldest]);
  const year = now.getFullYear();
  const statuses: Record<string, string> = Object.assign(Object.create(null), {
    read: t("Оқылды", "Прочитано"),
    reading: t("Оқып жүрмін", "Читаю"),
    unread: t("Оқылмаған", "Не прочитано"),
    wish: t("Қалаулар", "Желаемое"),
  });
  const date = new Intl.DateTimeFormat(t("kk-KZ", "ru-RU"), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const invalid = !!from && !!to && from > to;
  return (
    <section className="reading-history">
      <div className="metrics">
        {totals.map((value, i) => (
          <div key={i}>
            <small>
              {[t("Апта", "Неделя"), t("Ай", "Месяц"), t("Жыл", "Год")][i]}
            </small>
            <b>
              {value.completed} · {value.pages}
            </b>
            <small>{t("Кітап · бет", "Книги · страницы")}</small>
          </div>
        ))}
      </div>
      <Goal
        key={year}
        {...{ year, owner, t }}
        completed={totals[2].completed}
      />
      <p>
        {t(
          "Барлық кітаптар есепке алынады. Әр оқылымда алдыңғы ең жоғары көрсеткіштен асқан беттер ғана қосылады.",
          "Итоги по всей библиотеке. Каждое повторное чтение учитывается отдельно. Внутри одного чтения считаются только страницы сверх прежнего максимума.",
        )}
      </p>
      <h2>
        {t("Оқиғалар", "События")} · {events.length}
      </h2>
      <div className="actions bar" onChange={() => show(40)}>
        <input
          type="search"
          aria-label={t("Іздеу", "Поиск")}
          placeholder={t("Атауы, авторы, ISBN", "Название, автор, ISBN")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <ShelfFilterPicker
          books={books}
          wish={null}
          selected={filters}
          t={t}
          change={(items) => {
            filter(items);
            show(40);
          }}
        />
        <select
          aria-label={t("Оқиға күйі", "Статус события")}
          value={status}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{t("Барлық күйлер", "Все статусы")}</option>
          {Object.entries(statuses).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
        <label>
          {t("Бастап", "С даты")}
          <input
            type="date"
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          {t("Дейін", "По дату")}
          <input type="date" value={to} onChange={(e) => end(e.target.value)} />
        </label>
        <select
          aria-label={t("Сұрыптау", "Сортировка")}
          value={oldest ? "asc" : "desc"}
          onChange={(e) => sort(e.target.value === "asc")}
        >
          <option value="desc">{t("Алдымен жаңалары", "Сначала новые")}</option>
          <option value="asc">{t("Алдымен ескілері", "Сначала старые")}</option>
        </select>
        {(from || to || query || filters.length > 0 || status) && (
          <button
            onClick={() => {
              start("");
              end("");
              search("");
              filter([]);
              choose("");
              show(40);
            }}
          >
            {t("Сүзгілерді тазарту", "Сбросить фильтры")}
          </button>
        )}
      </div>
      {invalid ? (
        <p role="alert">
          {t("Күндер ретін тексеріңіз.", "Начальная дата позже конечной.")}
        </p>
      ) : (
        !events.length && <p>{t("Жазбалар жоқ.", "Нет записей.")}</p>
      )}
      <ol>
        {events.slice(0, limit).map(({ event, id, title, index, time }) => (
          <li key={id + ":" + index}>
            <button onClick={() => open(id)}>
              <strong>{title}</strong>
              <span>
                {statuses[event.status] ?? event.status} ·{" "}
                {t("Бет", "Страница")} {event.page} · {t("Оқылым", "Чтение")}{" "}
                {event.cycle}
              </span>
              <small>
                {Number.isFinite(time)
                  ? date.format(time)
                  : t("Күні белгісіз", "Дата неизвестна")}
              </small>
            </button>
          </li>
        ))}
      </ol>
      {events.length > limit && (
        <button onClick={() => show((n) => n + 40)}>
          {t("Тағы көрсету", "Показать ещё")}
        </button>
      )}
    </section>
  );
}
