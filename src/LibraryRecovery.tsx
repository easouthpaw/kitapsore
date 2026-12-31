import { useState } from "react";
import { createBackup } from "./backupJob";
import { db, download } from "./store";
import type { T } from "./main";

export function LibraryRecovery({
  owner,
  signal,
  t,
  incomplete,
}: {
  owner: string;
  signal: AbortSignal;
  t: T;
  incomplete: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(repair: boolean) {
    if (signal.aborted || busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (repair) {
        const { repairProfileSnapshot } = await import("./migrationCutover");
        await repairProfileSnapshot(db, owner, signal);
        signal.throwIfAborted();
        location.reload();
      } else {
        const zip = await createBackup(owner);
        signal.throwIfAborted();
        download("KitapSore-recovery.zip", zip, "application/zip");
        setMessage(
          t(
            "Жүктеулерден ZIP файлын тексеріңіз.",
            "Проверьте ZIP в загрузках браузера.",
          ),
        );
      }
    } catch (error) {
      if (!signal.aborted)
        setMessage(
          error instanceof Error && error.message === "missing source"
            ? t(
                "Бастапқы кітаптар жеткіліксіз. Қалпына келтіру тоқтатылды.",
                "Исходных книг недостаточно. Восстановление остановлено.",
              )
            : repair
              ? t(
                  "Сөре қалпына келмеді. Бетті жаңартыңыз.",
                  "Не удалось восстановить полку. Обновите страницу и повторите попытку.",
                )
              : t(
                  "ZIP жасалмады. Бос орынды тексеріңіз.",
                  "Не удалось создать ZIP. Проверьте свободное место.",
                ),
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="recovery">
      {incomplete && (
        <p>
          {t(
            "Жаңа кітапхана толық емес. Алдымен ZIP көшірмесін сақтаңыз. Сөре осы құрылғыдағы бастапқы кітаптардан қайта жасалады.",
            "В новой базе не хватает записей. Сначала сохраните ZIP. Восстановление заново соберёт полку из исходных книг на этом устройстве.",
          )}
        </p>
      )}
      <button className="outline" disabled={busy} onClick={() => run(false)}>
        {t(
          "Бастапқы кітаптарды жүктеп алу · ZIP",
          "Скачать исходные книги · ZIP",
        )}
      </button>
      {incomplete && (
        <button className="primary" disabled={busy} onClick={() => run(true)}>
          {t("Сөрені қалпына келтіру", "Восстановить полку")}
        </button>
      )}
      <div role="status">{busy ? t("Өңделуде…", "Подождите…") : message}</div>
    </section>
  );
}
