import { useState } from "react";
import type { Session } from "./cloud";
import type { T } from "./main";

export function RemoveAccount({
  session,
  busy,
  remove,
  t,
}: {
  session: Session;
  busy: boolean;
  remove: (password: string) => Promise<void>;
  t: T;
}) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="danger" disabled={busy} onClick={() => setOpen(true)}>
        {t("Аккаунтты жою", "Удалить аккаунт")}
      </button>
    );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (
          busy ||
          !confirm(
            t(
              "Аккаунт пен осы браузердегі сөрені біржола жою керек пе?",
              "Навсегда удалить аккаунт и его полку в этом браузере?",
            ),
          )
        )
          return;
        const form = event.currentTarget;
        const password = String(new FormData(form).get("password") ?? "");
        form.reset();
        void remove(password);
      }}
    >
      <h3>{t("Аккаунтты жою", "Удалить аккаунт")}</h3>
      <p>{session.email}</p>
      <p className="hint">
        {t(
          "Профиль, осы браузердегі кітаптар, жазбалар, оқу мақсаттары мен фон жойылады. Басқа құрылғылардағы көшірмелер қалады. Кітаптарды сақтау үшін жоғарыдағы ZIP көшірмесін жүктеп алыңыз.",
          "Будут удалены профиль, книги, заметки, цели чтения и фон в этом браузере. Копии на других устройствах останутся. Чтобы сохранить книги, скачайте ZIP выше.",
        )}
      </p>
      <label>
        {t("Кітаптардың көшірмесі", "Копия книг")}
        <select name="backup" required defaultValue="">
          <option disabled value="">
            {t("Таңдаңыз", "Выберите вариант")}
          </option>
          <option value="saved">
            {t("ZIP көшірмесін сақтадым", "Я сохранил ZIP")}
          </option>
          <option value="discard">
            {t("Көшірмесіз жою", "Удалить без копии")}
          </option>
        </select>
      </label>
      {session.password ? (
        <label>
          {t("Қазіргі құпиясөз", "Текущий пароль")}
          <input
            type="password"
            name="password"
            required
            autoComplete="current-password"
          />
        </label>
      ) : (
        <p>{t("Google арқылы растаңыз.", "Подтвердите вход через Google.")}</p>
      )}
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>
          {t("Бас тарту", "Отмена")}
        </button>
        <button disabled={busy} className="danger">
          {t("Біржола жою", "Удалить навсегда")}
        </button>
      </div>
    </form>
  );
}
