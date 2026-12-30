import { useEffect, useState } from "react";
import { Check, ImagePlus } from "lucide-react";
import { db, type Background } from "./store";
import type { T } from "./main";

const images = {
  reader: "/reader.png",
  steppe: "/footer.webp",
  books: "/books.webp",
};
const initial: Background = { kind: "reader", position: 50 };

async function prepare(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error();
  const image = await createImageBitmap(file);
  try {
    if (!image.width || !image.height || image.width * image.height > 40000000)
      throw Error();
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas
      .getContext("2d")!
      .drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error())),
        "image/webp",
        0.91,
      ),
    );
  } finally {
    image.close();
  }
}

export function useBackground(owner: string, t: T) {
  const [record, setRecord] = useState<{ owner: string; value: Background }>();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const value = record?.owner === owner ? record.value : initial;
  useEffect(() => {
    let live = true;
    setMessage("");
    setRecord(undefined);
    if (owner !== "guest")
      db.backgrounds
        .get(owner)
        .then((v) => {
          if (live) setRecord({ owner, value: v || initial });
        })
        .catch(() => {
          if (live) setMessage("IndexedDB");
        });
    return () => {
      live = false;
    };
  }, [owner]);
  useEffect(() => {
    if (!value.photo) {
      setUrl("");
      return;
    }
    const src = URL.createObjectURL(value.photo);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [value.photo]);
  async function save(next: Background, file?: File) {
    if (busy || owner === "guest") return;
    setBusy(true);
    setMessage("");
    try {
      if (file)
        next = { kind: "custom", position: 50, photo: await prepare(file) };
      await db.backgrounds.put(next, owner);
      setRecord({ owner, value: next });
      setMessage(t("Фон сақталды", "Фон сохранён"));
    } catch {
      setMessage(
        t(
          "Сақталмады. Файл мен бос орынды тексеріңіз.",
          "Не удалось сохранить фон. Проверьте формат, размер файла и свободное место.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  const labels = {
    reader: t("Қар барысы", "Барс"),
    steppe: t("Дала", "Степь"),
    books: t("Кітаптар", "Книги"),
  };
  const preview = (
    <div className={"land bg-" + value.kind}>
      {value.kind === "custom" ? (
        url && (
          <img
            src={url}
            alt={t("Профиль фоны", "Фон профиля")}
            style={{
              objectPosition: value.position + "% " + value.position + "%",
            }}
          />
        )
      ) : (
        <img src={images[value.kind]} alt={labels[value.kind]} />
      )}
    </div>
  );
  const picker = (
    <section className="background-picker">
      <h2>{t("Профиль фоны", "Фон профиля")}</h2>
      <fieldset disabled={busy || record?.owner !== owner}>
        <div className="presets">
          {(Object.keys(images) as (keyof typeof images)[]).map((kind) => (
            <button
              type="button"
              key={kind}
              aria-pressed={value.kind === kind}
              onClick={() => save({ ...value, kind })}
            >
              <span className={"land bg-" + kind}>
                <img alt="" src={images[kind]} />
              </span>
              {labels[kind]}
              {value.kind === kind && <Check />}
            </button>
          ))}
        </div>
        <div className="actions">
          <label className="file outline">
            <ImagePlus />
            {t("Сурет жүктеу", "Загрузить фото")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void save(value, file);
              }}
            />
          </label>
          {value.photo && value.kind !== "custom" && (
            <button onClick={() => save({ ...value, kind: "custom" })}>
              {t("Менің суретім", "Моё фото")}
            </button>
          )}
          {value.photo && (
            <button
              onClick={() =>
                save(
                  value.kind === "custom"
                    ? initial
                    : { kind: value.kind, position: 50 },
                )
              }
            >
              {t("Суретті өшіру", "Удалить фото")}
            </button>
          )}
        </div>
        {value.kind === "custom" && (
          <label>
            {t("Суретті жылжыту", "Положение фото")}
            <input
              type="range"
              min={0}
              max={100}
              value={value.position}
              onChange={(e) =>
                setRecord({
                  owner,
                  value: { ...value, position: Number(e.target.value) },
                })
              }
              onPointerUp={(e) =>
                save({ ...value, position: Number(e.currentTarget.value) })
              }
              onKeyUp={(e) =>
                save({ ...value, position: Number(e.currentTarget.value) })
              }
            />
          </label>
        )}
      </fieldset>
      <p>
        {t(
          "JPG, PNG, WebP · 10 МБ дейін. Фон осы браузерде сақталады.",
          "JPG, PNG, WebP до 10 МБ. Фон сохраняется в этом браузере.",
        )}
      </p>
      <small role="status">{message}</small>
    </section>
  );
  return { preview, picker };
}
