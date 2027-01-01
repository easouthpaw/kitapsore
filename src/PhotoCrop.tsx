import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { frame, project, type Corners, type Pixels } from "./perspective";
import type { T } from "./main";

function quarterTurn(image: HTMLCanvasElement) {
  const next = document.createElement("canvas");
  next.width = image.height;
  next.height = image.width;
  const ctx = next.getContext("2d")!;
  ctx.translate(next.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(image, 0, 0);
  return next;
}

function encode(image: HTMLCanvasElement) {
  const url = image.toDataURL("image/webp", 0.86);
  if (url.length > 5000000 || !url.startsWith("data:image/"))
    throw Error("image");
  return url;
}

export function PhotoCrop({
  image,
  t,
  apply,
  close,
}: {
  image: HTMLCanvasElement;
  t: T;
  apply: (url: string) => void;
  close: () => void;
}) {
  const [source, setSource] = useState(image);
  const { width, height } = source;
  const [corners, setCorners] = useState(() => frame(width, height));
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useLayoutEffect(() => {
    canvas.current?.getContext("2d")?.drawImage(source, 0, 0);
  }, [source, preview]);
  const size = useMemo(() => {
    try {
      return project(corners, width, height);
    } catch {
      return null;
    }
  }, [corners, width, height]);
  const labels = [
    t("Жоғарғы сол жақ", "Верхний левый угол"),
    t("Жоғарғы оң жақ", "Верхний правый угол"),
    t("Төменгі оң жақ", "Нижний правый угол"),
    t("Төменгі сол жақ", "Нижний левый угол"),
  ];
  function move(i: number, x: number, y: number) {
    setCorners((previous) => {
      const next = [...previous] as Corners;
      next[i] = {
        x: Math.min(width, Math.max(0, x)),
        y: Math.min(height, Math.max(0, y)),
      };
      return next;
    });
    setError(false);
  }
  function reset(next: HTMLCanvasElement) {
    setSource(next);
    setCorners(frame(next.width, next.height));
    setError(false);
  }
  function process() {
    if (!size || busy) return;
    setError(false);
    setBusy(true);
    function fail() {
      worker.current?.terminate();
      setBusy(false);
      setError(true);
    }
    try {
      const full = frame(width, height);
      if (
        corners.every(
          (point, i) => point.x === full[i].x && point.y === full[i].y,
        )
      ) {
        setPreview(encode(source));
        setBusy(false);
        return;
      }
      const task = new Worker(
        new URL("./perspective.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.current = task;
      task.onerror = task.onmessageerror = fail;
      task.onmessage = ({ data }: MessageEvent<Pixels>) => {
        task.terminate();
        try {
          const output = document.createElement("canvas");
          output.width = data.width;
          output.height = data.height;
          const ctx = output.getContext("2d")!;
          const pixels = ctx.createImageData(data.width, data.height);
          pixels.data.set(data.data);
          ctx.putImageData(pixels, 0, 0);
          setPreview(encode(output));
          setBusy(false);
        } catch {
          fail();
        }
      };
      const pixels = source.getContext("2d")!.getImageData(0, 0, width, height);
      task.postMessage(
        { source: { width, height, data: pixels.data }, corners },
        [pixels.data.buffer],
      );
    } catch {
      fail();
    }
  }
  return (
    <div className="photo-crop">
      <h2>{t("Фотосуретті өңдеу", "Обработка фото")}</h2>
      {preview ? (
        <img alt={t("Нәтиже", "Результат обработки")} src={preview} />
      ) : (
        <>
          <p>
            {t(
              "Төрт бұрышты сурет шеттеріне жылжытыңыз. Пернетақтада көрсеткілерді пайдаланыңыз.",
              "Перетащите четыре угла к краям книги. Для точной настройки используйте стрелки.",
            )}
          </p>
          <div
            className="crop-area"
            ref={area}
            style={{ width: `min(100%, ${(50 * width) / height}dvh)` }}
          >
            <canvas ref={canvas} width={width} height={height} />
            <svg
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polygon
                points={corners.map(({ x, y }) => x + "," + y).join(" ")}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {corners.map(({ x, y }, i) => (
              <button
                key={labels[i]}
                type="button"
                disabled={busy}
                aria-label={labels[i]}
                title={labels[i]}
                style={{
                  left: (100 * x) / width + "%",
                  top: (100 * y) / height + "%",
                }}
                onPointerDown={(e) =>
                  e.currentTarget.setPointerCapture(e.pointerId)
                }
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const box = area.current!.getBoundingClientRect();
                  move(
                    i,
                    ((e.clientX - box.left) * width) / box.width,
                    ((e.clientY - box.top) * height) / box.height,
                  );
                }}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 10 : 1;
                  const dx =
                    e.key === "ArrowRight"
                      ? step
                      : e.key === "ArrowLeft"
                        ? -step
                        : 0;
                  const dy =
                    e.key === "ArrowDown"
                      ? step
                      : e.key === "ArrowUp"
                        ? -step
                        : 0;
                  if (!dx && !dy) return;
                  e.preventDefault();
                  move(i, x + dx, y + dy);
                }}
              />
            ))}
          </div>
        </>
      )}
      {size ? (
        <p>
          {size.width} × {size.height} px
        </p>
      ) : (
        <p role="alert">
          {t(
            "Бұрыштарды түзетіңіз.",
            "Углы должны идти по порядку без пересечений.",
          )}
        </p>
      )}
      {error && (
        <p role="alert">
          {t(
            "Фото өңделмеді.",
            "Не удалось обработать фото. Попробуйте меньший размер.",
          )}
        </p>
      )}
      <div className="actions">
        {preview ? (
          <>
            <button
              type="button"
              className="primary"
              onClick={() => apply(preview)}
            >
              {t("Қолдану", "Применить фото")}
            </button>
            <button type="button" onClick={() => setPreview("")}>
              {t("Артқа", "Назад")}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="primary"
              disabled={busy || !size}
              onClick={process}
            >
              {t("Алдын ала көру", "Предпросмотр")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const [a, b, c, d] = corners;
                const turn = ({ x, y }: Corners[number]) => ({
                  x: height - y,
                  y: x,
                });
                setCorners([turn(d), turn(a), turn(b), turn(c)]);
                setSource(quarterTurn(source));
                setError(false);
              }}
            >
              {t("90° бұру", "Повернуть на 90°")}
            </button>
            <button type="button" disabled={busy} onClick={() => reset(image)}>
              {t("Бастапқы күй", "Сбросить")}
            </button>
          </>
        )}
        <button type="button" onClick={close}>
          {t("Бас тарту", "Отмена")}
        </button>
      </div>
    </div>
  );
}
