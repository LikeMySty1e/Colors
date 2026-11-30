"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { defaultColor, normalizeHex, referenceColors, toRgb } from "@/lib/colors";
import { changePalette, readPalette, type PaletteColor } from "@/lib/palette-db";
import { initialOrder, moveColor, orderColors, readPaletteOrder, shuffleColors, sortLabels, storePaletteOrder, type PaletteOrder, type SortMode } from "@/lib/palette-order";
import ColorDetails from "./ColorDetails";
import PaletteDisk from "./PaletteDisk";
import PhotoSampler from "./PhotoSampler";

export default function ColorStudio({ initialPhotoMode = false }: { initialPhotoMode?: boolean }) {
  const [colors, setColors] = useState<PaletteColor[]>([]);
  const [selected, setSelected] = useState(defaultColor);
  const [draft, setDraft] = useState(defaultColor);
  const [photoMode, setPhotoMode] = useState(initialPhotoMode);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [order, setOrder] = useState(initialOrder);
  const draggedSwatch = useRef<string>();
  const paletteHex = useMemo(() => orderColors(colors.map(color => color.hex), order), [colors, order]);
  const colorsByHex = useMemo(() => new Map(colors.map(color => [color.hex, color])), [colors]);
  const canReorder = order.mode === "custom" && colors.length > 1;
  const selectedColor = colors.find(color => color.hex === selected);
  const [red, green, blue] = toRgb(selected);

  useEffect(() => {
    let active = true;
    setOrder(readPaletteOrder());
    readPalette().then(saved => {
      if (active) {
        setColors(saved);
        setSelected(saved[0]?.hex ?? defaultColor);
        setDraft(saved[0]?.hex ?? defaultColor);
        setReady(true);
      }
    }).catch(() => {
      if (active) setStorageError(true);
    });
    return () => { active = false; };
  }, []);

  function updateOrder(next: PaletteOrder) {
    setOrder(next);
    storePaletteOrder(next);
  }

  function changeSort(mode: SortMode) {
    if (mode === "random") {
      updateOrder({ ...order, mode, random: shuffleColors(paletteHex) });
    } else {
      updateOrder({ ...order, mode, custom: order.custom.length ? order.custom : paletteHex });
    }
  }

  function reorder(source: string, target: string) {
    if (!canReorder) return;
    const next = moveColor(paletteHex, source, target);
    if (next === paletteHex) return;
    updateOrder({ ...order, custom: next });
    setMessage("Порядок цветов обновлён");
  }

  function select(color: string) {
    setSelected(color);
    setDraft(color);
    setMessage("");
  }

  async function save(remove = false) {
    const color = remove ? selected : normalizeHex(draft);
    if (!color || busy || !ready) return;
    setBusy(true);
    try {
      const next = await changePalette({ type: remove ? "remove" : "add", hex: color });
      setColors(next);
      if (!remove) select(color);
      setMessage(remove ? "Цвет удалён" : colors.some(item => item.hex === color) ? "Цвет уже в палитре" : "Цвет сохранён");
    } catch {
      setMessage("Не удалось обновить палитру.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails(color: PaletteColor) {
    try {
      setColors(await changePalette({ type: "details", color }));
      setMessage("Детали сохранены");
    } catch {
      setMessage("Не удалось сохранить детали.");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(selected);
      setMessage("HEX скопирован");
    } catch {
      setMessage("Не удалось скопировать HEX.");
    }
  }

  return (
    <div className="color-studio" style={{ "--interface-color": hovered ?? selected } as CSSProperties}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true" />Colors</Link>
          <div className="studio-heading">
            <h1>Цветовая студия<span>.</span></h1>
            <p>Соберите палитру из любимых оттенков и цветов с фотографий.</p>
          </div>
          <nav className="segments" aria-label="Рабочая область">
            <button onClick={() => setPhotoMode(false)} aria-pressed={!photoMode}>Палитра</button>
            <button onClick={() => { setPhotoMode(true); setHovered(null); }} aria-pressed={photoMode}>Из фото</button>
          </nav>
          <span className="storage"><i />{storageError ? "Хранилище недоступно" : ready ? "Локальная палитра" : "Загрузка палитры"}</span>
        </div>
      </header>
      <main className="studio">
        <div className="workspace">
          <section className="panel work-panel" aria-labelledby="work-title">
            <div className="panel-heading">
              <h2 id="work-title">{photoMode ? "Цвет из фото" : "Круговая палитра"}</h2>
              {!photoMode && <span className="count" aria-label="Цветов в палитре">{colors.length}</span>}
            </div>
            <div hidden={photoMode} className="disk-stage">
              <div className="disk-grid" aria-hidden="true" />
              <PaletteDisk colors={paletteHex} selected={selected} onSelect={select} onHover={setHovered} onReorder={canReorder ? reorder : undefined}>
                {selectedColor && <ColorDetails key={selectedColor.hex} color={selectedColor} onSave={saveDetails} />}
              </PaletteDisk>
            </div>
            <div hidden={!photoMode}><PhotoSampler onSample={select} /></div>
            {!photoMode && <div className="work-footer"><span>{canReorder ? "Нажмите на сектор, чтобы выбрать цвет, или перетащите его" : colors.length ? "Нажмите на сектор, чтобы выбрать цвет" : "Сохраните свой цвет или выберите оттенок из исходного набора."}</span></div>}
          </section>
          <aside className="sidebar">
            <section className="panel inspector" aria-labelledby="color-title">
              <div className="panel-heading"><h2 id="color-title">Активный цвет</h2></div>
              <div className="color-preview" style={{ background: selected }} />
              <div className="color-values">
                <div><span>HEX</span><strong>{selected}</strong></div>
                <div><span>RGB</span><strong>{red}, {green}, {blue}</strong></div>
                <button className="button copy" onClick={copy}>Копировать</button>
              </div>
              <form className="color-form" onSubmit={event => { event.preventDefault(); void save(); }}>
                <label htmlFor="color-hex">Добавить цвет</label>
                <div className="input-row">
                  <input type="color" aria-label="Выбрать цвет" value={selected} onChange={event => select(event.target.value.toUpperCase())} />
                  <input id="color-hex" type="text" value={draft} spellCheck={false} autoComplete="off" maxLength={7}
                    onChange={event => {
                      setDraft(event.target.value);
                      setMessage("");
                      const color = normalizeHex(event.target.value);
                      if (color) setSelected(color);
                    }} />
                  <button className="button primary" disabled={!ready || busy || !normalizeHex(draft)}>Сохранить</button>
                </div>
              </form>
              <div className="inspector-footer">
                <span role="status">{message}</span>
                {selectedColor && <button className="text-button" disabled={!ready || busy} onClick={() => void save(true)}>Удалить цвет</button>}
              </div>
            </section>
            <section className="panel collection" aria-labelledby="collection-title">
              <div className="panel-heading"><h2 id="collection-title">Коллекция</h2><span className="count">{colors.length}</span></div>
              {!photoMode && (
                <div className="palette-sort">
                  <label htmlFor="palette-sort">Сортировка на диске</label>
                  <div className="sort-controls">
                    <select id="palette-sort" value={order.mode} onChange={event => changeSort(event.target.value as SortMode)}>
                      {Object.entries(sortLabels).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
                    </select>
                    {order.mode === "random" && <button className="button" disabled={colors.length < 2}
                      onClick={() => changeSort("random")}>Перемешать</button>}
                  </div>
                </div>
              )}
              <div className="swatches">
                {paletteHex.map((color, index) => {
                  const details = colorsByHex.get(color);
                  return <button key={color} aria-label={color} aria-pressed={selected === color}
                    title={[color, details?.note, details?.date].filter(Boolean).join(" · ")}
                    style={{ "--swatch": color } as CSSProperties}
                    draggable={!photoMode && canReorder}
                    onDragStart={event => {
                      draggedSwatch.current = color;
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", color);
                    }}
                    onDragEnd={() => { draggedSwatch.current = undefined; }}
                    onDragOver={event => {
                      if (draggedSwatch.current) event.preventDefault();
                    }}
                    onDrop={event => {
                      if (!draggedSwatch.current) return;
                      event.preventDefault();
                      reorder(draggedSwatch.current, color);
                      draggedSwatch.current = undefined;
                    }}
                    onKeyDown={event => {
                      if (photoMode || !canReorder || !event.altKey) return;
                      const offset = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
                      const target = paletteHex[index + offset];
                      if (offset && target) {
                        event.preventDefault();
                        reorder(color, target);
                      }
                    }}
                    onPointerEnter={event => { if (event.pointerType !== "touch") setHovered(color); }}
                    onPointerLeave={() => setHovered(null)}
                    onClick={() => select(color)} />;
                })}
                {!colors.length && <p>Добавьте первый цвет в коллекцию.</p>}
              </div>
            </section>
            <section className="panel collection" aria-labelledby="reference-title">
              <div className="panel-heading"><h2 id="reference-title">Исходные цвета</h2></div>
              <p className="reference-note">Выберите оттенок и нажмите «Сохранить».</p>
              <div className="swatches">
                {referenceColors.map(({ label, hex }) => (
                  <button key={hex} aria-label={label} title={label + " · " + hex}
                    style={{ "--swatch": hex } as CSSProperties}
                    onClick={() => select(hex)} />
                ))}
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
