import { memo, useMemo } from "react";
import { X } from "lucide-react";
import type { Book } from "./book";
import type { T } from "./main";
import { filterGroups, type Field, type ShelfFilter } from "./shelfFilters";

export const ShelfFilterPicker = memo(function ShelfFilterPicker({
  books,
  wish,
  selected,
  change,
  t,
}: {
  books: Book[];
  wish: boolean | null;
  selected: ShelfFilter[];
  change: (items: ShelfFilter[]) => void;
  t: T;
}) {
  const groups = useMemo(() => filterGroups(books, wish), [books, wish]);
  const labels: Record<Field, string> = {
    status: t("Оқу күйі", "Статус"),
    author: "Автор",
    publisher: t("Баспа", "Издательство"),
    genre: t("Жанр", "Жанр"),
    language: t("Тіл", "Язык"),
    series: t("Серия", "Серия"),
    collection: t("Жинақ", "Коллекция"),
  };
  function label(field: Field, value: string) {
    if (field !== "status") return value;
    if (value === "read") return t("Оқылды", "Прочитано");
    if (value === "reading") return t("Оқып жүрмін", "Читаю");
    return t("Оқылмаған", "Не прочитано");
  }
  return (
    <>
      <select
        value=""
        aria-label={t("Сүзгі", "Фильтр")}
        onChange={(event) => {
          const option = event.currentTarget.selectedOptions[0];
          const field = option.dataset.field as Field | undefined;
          if (field) change([...selected, { field, value: option.value }]);
        }}
      >
        <option disabled value="">
          {t("Сүзгі қосу", "Добавить фильтр")}
        </option>
        {groups.map(({ field, values }) => (
          <optgroup key={field} label={labels[field]}>
            {[...values].map((value) => (
              <option
                key={value}
                value={value}
                data-field={field}
                disabled={selected.some(
                  (item) => item.field === field && item.value === value,
                )}
              >
                {label(field, value)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {selected.map(({ field, value }, i) => {
        const title = labels[field] + " · " + label(field, value);
        return (
          <button
            className="active-filter"
            key={field + ":" + value}
            title={title}
            aria-label={
              t("Сүзгіні алып тастау", "Убрать фильтр") + " · " + title
            }
            onClick={() => change(selected.filter((_, index) => i !== index))}
          >
            <span>{title}</span>
            <X aria-hidden="true" />
          </button>
        );
      })}
    </>
  );
});
