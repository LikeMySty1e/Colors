"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { toHex } from "@/lib/colors";
import { readCollectionPhoto, saveCollectionPhoto } from "@/lib/palette-db";
import { contrastColors } from "@/lib/photo-contrast";
import PhotoLoupe from "./PhotoLoupe";

type Point = { x: number; y: number };
export type SampleBounds = Point & { width: number; height: number };
type SelectionSize = number | "rectangle";
type Cursor = { pixel: Point; screen: Point };

function rectangleBetween(start: Point, end: Point): SampleBounds {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x) + 1,
    height: Math.abs(start.y - end.y) + 1,
  };
}

function centeredSample(canvas: HTMLCanvasElement, point: Point, radius: number): SampleBounds {
  const diameter = radius * 2 + 1;
  const width = Math.min(diameter, canvas.width);
  const height = Math.min(diameter, canvas.height);
  return {
    x: Math.max(0, Math.min(point.x - radius, canvas.width - width)),
    y: Math.max(0, Math.min(point.y - radius, canvas.height - height)),
    width,
    height,
  };
}

export default function PhotoSampler({ collectionId, enabled, busy, onSample, onCreateCollection }: {
  collectionId: string;
  enabled: boolean;
  busy: boolean;
  onCreateCollection: (colors: string[], photo: Blob) => void;
  onSample: (color: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ point: Point; pointerId: number } | null>(null);
  const loadVersion = useRef(0);
  const [photo, setPhoto] = useState<{ width: number; height: number; source: Blob; saved: boolean }>();
  const [saving, setSaving] = useState(false);
  const [selection, setSelection] = useState<SampleBounds>();
  const [cursor, setCursor] = useState<Cursor>();
  const [size, setSize] = useState<SelectionSize>(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !photo) return;

    function resizeSample(event: WheelEvent) {
      if (event.ctrlKey || !event.deltaY || drag.current) return;
      event.preventDefault();
      setSelection(undefined);
      setCursor({
        pixel: pointAt(canvas!, event.clientX, event.clientY),
        screen: { x: event.clientX, y: event.clientY },
      });
      const maxRadius = Math.min(100, Math.ceil((Math.max(photo!.width, photo!.height) - 1) / 2));
      const direction = event.deltaY < 0 ? 1 : -1;
      setSize(previous => {
        const radius = typeof previous === "number" ? previous : 0;
        const step = Math.max(1, Math.round(radius * 0.15));
        return Math.max(0, Math.min(maxRadius, radius + direction * step));
      });
    }

    canvas.addEventListener("wheel", resizeSample, { passive: false });
    return () => canvas.removeEventListener("wheel", resizeSample);
  }, [photo]);

  const loadPhoto = useCallback(async (file: Blob, saved = false) => {
    const version = ++loadVersion.current;
    setError("");
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file);
      const canvas = canvasRef.current;
      if (!canvas || version !== loadVersion.current) return;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error();
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      context.drawImage(bitmap, 0, 0);
      setSelection(undefined);
      setCursor(undefined);
      setSize(0);
      drag.current = null;
      setPhoto({ width: bitmap.width, height: bitmap.height, source: file, saved });
    } catch {
      if (version === loadVersion.current) setError("Не удалось открыть изображение.");
    } finally {
      bitmap?.close();
    }
  }, []);

  useEffect(() => {
    if (!enabled || loadVersion.current) return;
    let active = true;
    void readCollectionPhoto(collectionId).then(file => {
      if (active && file && !loadVersion.current) void loadPhoto(file, true);
    }).catch(() => {
      if (active && !loadVersion.current) setError("Не удалось прочитать фото коллекции.");
    });
    return () => { active = false; };
  }, [collectionId, enabled, loadPhoto]);

  function createContrastCollection() {
    const canvas = canvasRef.current;
    if (!canvas || !photo || busy) return;
    try {
      const colors = contrastColors(canvas);
      if (colors.length) onCreateCollection(colors, photo.source);
      else setError("В выбранном фото не найдено видимых цветов.");
    } catch {
      setError("Не удалось получить цвета из фото.");
    }
  }

  async function savePhoto() {
    if (!photo || photo.saved || saving) return;
    setSaving(true);
    setError("");
    try {
      await saveCollectionPhoto(collectionId, photo.source);
      setPhoto(current => current?.source === photo.source ? { ...current, saved: true } : current);
    } catch {
      setError("Не удалось сохранить фото коллекции.");
    } finally {
      setSaving(false);
    }
  }

  function pointAt(canvas: HTMLCanvasElement, clientX: number, clientY: number): Point {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width - 1, Math.floor((clientX - rect.left) * canvas.width / rect.width))),
      y: Math.max(0, Math.min(canvas.height - 1, Math.floor((clientY - rect.top) * canvas.height / rect.height))),
    };
  }

  function movePointer(event: PointerEvent<HTMLCanvasElement>) {
    const point = pointAt(event.currentTarget, event.clientX, event.clientY);
    if (event.pointerType !== "touch") {
      setCursor({ pixel: point, screen: { x: event.clientX, y: event.clientY } });
    }
    if (drag.current?.pointerId === event.pointerId && size === "rectangle") {
      setSelection(rectangleBetween(drag.current.point, point));
    }
  }

  function finishSelection(event: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    const canvas = event.currentTarget;
    const end = pointAt(canvas, event.clientX, event.clientY);
    const sample = size === "rectangle"
      ? rectangleBetween(drag.current.point, end)
      : centeredSample(canvas, end, size);
    drag.current = null;
    setSelection(sample);
    try {
      const { x, y, width, height } = sample;
      const data = canvas.getContext("2d")?.getImageData(x, y, width, height).data;
      if (!data) return;
      let red = 0, green = 0, blue = 0, weight = 0;
      for (let index = 0; index < data.length; index += 4) {
        const alpha = data[index + 3];
        red += data[index] * alpha;
        green += data[index + 1] * alpha;
        blue += data[index + 2] * alpha;
        weight += alpha;
      }
      if (!weight) {
        setError("Выбранная область полностью прозрачна.");
        return;
      }
      setError("");
      onSample(toHex(red / weight, green / weight, blue / weight));
    } catch {
      setError("Не удалось прочитать цвет. Попробуйте выбрать меньшую область.");
    }
  }

  function cancelSelection() {
    drag.current = null;
    setSelection(undefined);
    setCursor(undefined);
  }

  const canvas = canvasRef.current;
  const hoverSample = canvas && cursor && centeredSample(canvas, cursor.pixel, size === "rectangle" ? 0 : size);
  const rectangle = size === "rectangle" ? selection : hoverSample ?? selection;
  const singlePixel = rectangle?.width === 1 && rectangle.height === 1;

  return (
    <div className="photo-sampler">
      <div className="photo-toolbar">
        <div className="segments" aria-label="Режим выбора">
          <button type="button" aria-pressed={size === 0} onClick={() => { setSize(0); setSelection(undefined); }}>Пиксель</button>
          <button type="button" aria-pressed={size !== 0} onClick={() => { setSize("rectangle"); setSelection(undefined); }}>Область</button>
        </div>
        <div className="photo-actions">
          <label className="button upload">
            {photo ? "Заменить фото" : "Загрузить фото"}
            <input type="file" accept="image/*" aria-label="Загрузить фото" onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void loadPhoto(file);
            }} />
          </label>
          {photo && <button type="button" className="button" disabled={busy} onClick={createContrastCollection}>
            Создать контрастную коллекцию
          </button>}
          {photo && (photo.saved ? <span className="photo-saved" role="status">Фото сохранено</span> :
            <button type="button" className="button" disabled={saving} onClick={() => void savePhoto()}>
              {saving ? "Сохраняю фото…" : "Сохранить фото в коллекции"}
            </button>)}
        </div>
      </div>
      <div className="photo-stage">
        {!photo && <div className="photo-empty"><span aria-hidden="true">⊞</span><p>Загрузите изображение</p></div>}
        <div className="photo-frame" hidden={!photo} style={{
          width: photo ? `min(100%, ${photo.width}px, calc((var(--photo-stage-height) - 18px) * ${photo.width / photo.height}))` : undefined,
        }}>
          <canvas ref={canvasRef} aria-label="Изображение для выбора цвета"
            onPointerDown={event => {
              if (event.button !== 0 || drag.current) return;
              const canvas = event.currentTarget;
              const point = pointAt(canvas, event.clientX, event.clientY);
              if (event.pointerType !== "touch") {
                setCursor({ pixel: point, screen: { x: event.clientX, y: event.clientY } });
              }
              drag.current = { point, pointerId: event.pointerId };
              canvas.setPointerCapture(event.pointerId);
              setSelection(centeredSample(canvas, point, size === "rectangle" ? 0 : size));
            }}
            onPointerEnter={movePointer}
            onPointerMove={movePointer}
            onPointerLeave={() => setCursor(undefined)}
            onPointerUp={finishSelection}
            onPointerCancel={cancelSelection}
            onLostPointerCapture={() => { if (drag.current) cancelSelection(); }}
          />
          {photo && rectangle && <div className={singlePixel ? "photo-point" : "photo-area"} style={{
            left: (rectangle.x + (singlePixel ? 0.5 : 0)) / photo.width * 100 + "%",
            top: (rectangle.y + (singlePixel ? 0.5 : 0)) / photo.height * 100 + "%",
            width: singlePixel ? undefined : rectangle.width / photo.width * 100 + "%",
            height: singlePixel ? undefined : rectangle.height / photo.height * 100 + "%",
          }} />}
        </div>
        {photo && canvas && cursor && hoverSample && <PhotoLoupe source={canvas} cursor={cursor.screen} sample={hoverSample} />}
      </div>
      <div className="photo-meta">
        <span>{size === "rectangle" ? "Протяните прямоугольник для усреднения" : "Нажмите для выбора. Колёсико вверх увеличивает область, вниз — уменьшает."}</span>
        {photo && rectangle && <span>{rectangle.width} × {rectangle.height} px</span>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
