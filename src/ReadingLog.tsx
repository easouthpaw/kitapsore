import { useMemo, useState } from "react";
import type { Book } from "./book";
import type { T } from "./main";

export function ReadingLog({ events, t }: { events: Book["events"]; t: T }) {
  const [limit, setLimit] = useState(20);
  const locale = t("kk-KZ", "ru-RU");
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [locale],
  );
  const statuses = new Map([
    ["read", t("Оқылды", "Прочитано")],
    ["reading", t("Оқып жүрмін", "Читаю")],
    ["unread", t("Оқылмаған", "Не прочитано")],
    ["wish", t("Қалаулар", "Желаемое")],
  ]);
  return (
    <details className="reading-log">
      <summary>
        {t("Оқу тарихы", "История чтения")} · {events.length}
      </summary>
      {!events.length && (
        <p>{t("Оқу тарихы әзірге бос.", "Записей пока нет.")}</p>
      )}
      <ol>
        {events
          .slice(-limit)
          .reverse()
          .map((event, i) => {
            const time = Date.parse(event.date);
            return (
              <li key={events.length - i}>
                <strong>{statuses.get(event.status) ?? event.status}</strong>
                {" · "}
                {t("Бет", "Страница")} {event.page}
                <small>
                  {t("Оқылым", "Чтение")} {event.cycle} ·{" "}
                  {Number.isFinite(time)
                    ? date.format(time)
                    : t("Күні белгісіз", "Дата неизвестна")}
                </small>
              </li>
            );
          })}
      </ol>
      {limit < events.length && (
        <button onClick={() => setLimit(limit + 20)}>
          {t("Тағы көрсету", "Показать ещё")}
        </button>
      )}
    </details>
  );
}
