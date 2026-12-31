import { useEffect, useState } from "react";
import { createBackup, readBackup } from "./backupJob";
import { Dialog } from "./library";
import { librarySession } from "./librarySession";
import { assertCurrent, db, download, list, type Book } from "./store";
import type { T } from "./main";

export function StorageMode({
  owner,
  t,
  close,
}: {
  owner: string;
  t: T;
  close: () => void;
}) {
  const [controller] = useState(() => new AbortController());
  const [active, setActive] = useState<boolean>();
  const [backup, setBackup] = useState<Book[]>();
  const [step, setStep] = useState<"backup" | "switch" | "blocked">();
  const [failed, setFailed] = useState<"stale" | "error">();
  const [signal] = useState(() =>
    AbortSignal.any([controller.signal, librarySession().signal]),
  );
  useEffect(() => {
    const blocked = () => setStep("blocked");
    db.on("blocked", blocked);
    async function check() {
      const marker = db.verno === 4 && (await db.table("manifests").get(owner));
      if (!signal.aborted) setActive(Boolean(marker));
    }
    check().catch(() => setFailed("error"));
    return () => {
      controller.abort();
      db.on("blocked").unsubscribe(blocked);
    };
  }, [controller, owner, signal]);

  function cancel() {
    controller.abort();
    close();
  }
  async function proceed() {
    if (step || signal.aborted || active === undefined) return;
    try {
      if (!active && !backup) {
        setStep("backup");
        const zip = await createBackup(owner, signal);
        const name = "KitapSore-before-v4.zip";
        const rows = await readBackup(owner, new File([zip], name), [], signal);
        assertCurrent(await list(owner), rows);
        signal.throwIfAborted();
        download(name, zip, "application/zip");
        setBackup(rows);
      } else {
        setStep("switch");
        const { switchProfileStorage } = await import("./migrationCutover");
        await switchProfileStorage(db, owner, backup ?? null, signal);
        if (!signal.aborted) location.reload();
      }
    } catch (error) {
      if (!signal.aborted)
        setFailed(
          error instanceof Error && error.message === "stale"
            ? "stale"
            : "error",
        );
    } finally {
      if (!signal.aborted) setStep(undefined);
    }
  }
  return (
    <Dialog close={cancel}>
      <h2>{t("Сақтау режимі", "Режим хранения")}</h2>
      <div className="recovery">
        {failed ? (
          <>
            <p role="alert">
              {failed === "stale"
                ? t(
                    "Сөре өзгерді. Бетті жаңартып, қайта бастаңыз.",
                    "Полка изменилась. Обновите страницу и начните заново.",
                  )
                : t(
                    "Режимді тексеру немесе ауыстыру мүмкін болмады. Бетті жаңартып, бос орынды тексеріңіз.",
                    "Не удалось проверить или переключить режим. Обновите страницу и проверьте свободное место.",
                  )}
            </p>
            <button className="primary" onClick={() => location.reload()}>
              {t("Бетті жаңарту", "Обновить страницу")}
            </button>
          </>
        ) : active === undefined ? (
          "…"
        ) : (
          <>
            <strong>
              {active
                ? t("v4 · қосарлы жазу", "v4 · двойная запись")
                : t("v3 · бастапқы кітаптар", "v3 · исходные книги")}
            </strong>
            <p>
              {active
                ? t(
                    "Осы профильдің соңғы өзгерістері бастапқы кітаптарда қалады. Тек қосымша кестелердегі осы профильдің көшірмелері жойылады. База нұсқасы v4 болып қалады.",
                    "Все правки сохранятся в исходных книгах. Удалятся только дополнительные записи этого профиля. Версия базы в браузере останется v4.",
                  )
                : t(
                    "v4 — сынақ режимі. Осы профильдің кітаптары екі форматта сақталады. Қосымша орын қажет. Басқа қойындылардағы өзгерістерді сақтаңыз.",
                    "В тестовом режиме v4 книги этого профиля сохраняются в двух форматах. Это займёт дополнительное место. Сохраните правки в других вкладках.",
                  )}
            </p>
            {backup && (
              <p>
                {t("Кітап саны", "Книг в копии")} · {backup.length}.{" "}
                {t(
                  "ZIP тексерілді. Жалғастырмас бұрын файлдың жүктелгенін тексеріңіз.",
                  "Содержимое ZIP проверено. Перед включением убедитесь, что файл есть в загрузках.",
                )}
              </p>
            )}
            {step ? (
              <p role="status">
                {step === "blocked"
                  ? t(
                      "KitapSöre ашылған басқа қойындыларды жабыңыз.",
                      "Закройте другие вкладки KitapSöre для продолжения.",
                    )
                  : step === "backup"
                    ? t("ZIP тексерілуде…", "Проверяем ZIP…")
                    : t("Кітаптар тексерілуде…", "Проверяем книги…")}
              </p>
            ) : (
              <button className="primary" onClick={proceed}>
                {active
                  ? t("v3 режиміне оралу", "Вернуться к v3")
                  : backup
                    ? t("ZIP сақталды · v4 қосу", "ZIP сохранён · включить v4")
                    : t(
                        "ZIP көшірмесін жүктеп алу",
                        "Скачать ZIP перед переходом",
                      )}
              </button>
            )}
          </>
        )}
        <button className="outline" onClick={cancel}>
          {t("Бас тарту", "Отмена")}
        </button>
      </div>
    </Dialog>
  );
}
