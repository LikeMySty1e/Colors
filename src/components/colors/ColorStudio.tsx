"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { defaultColor, normalizeHex, referenceColors, toRgb } from "@/lib/colors";
import { changePalette, readPalette } from "@/lib/palette-db";
import PaletteDisk from "./PaletteDisk";
import PhotoSampler from "./PhotoSampler";

export default function ColorStudio({ initialPhotoMode = false }: { initialPhotoMode?: boolean }) {
  const [colors, setColors] = useState<string[]>([]);
  const [selected, setSelected] = useState(defaultColor);
  const [draft, setDraft] = useState(defaultColor);
  const [photoMode, setPhotoMode] = useState(initialPhotoMode);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [red, green, blue] = toRgb(selected);

  useEffect(() => {
    let active = true;
    readPalette().then(saved => {
      if (active) {
        setColors(saved);
        setSelected(saved[0] ?? defaultColor);
        setDraft(saved[0] ?? defaultColor);
        setReady(true);
      }
    }).catch(() => {
      if (active) setStorageError(true);
    });
    return () => { active = false; };
  }, []);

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
      const next = await changePalette(color, remove);
      setColors(next);
      if (!remove) select(color);
      setMessage(remove ? "Цвет удалён" : colors.includes(color) ? "Цвет уже в палитре" : "Цвет сохранён");
    } catch {
      setMessage("Не удалось обновить палитру.");
    } finally {
      setBusy(false);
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
          <nav className="segments" aria-label="Рабочая область">
            <button onClick={() => setPhotoMode(false)} aria-pressed={!photoMode}>Палитра</button>
            <button onClick={() => { setPhotoMode(true); setHovered(null); }} aria-pressed={photoMode}>Из фото</button>
          </nav>
          <span className="storage"><i />{storageError ? "Хранилище недоступно" : ready ? "Локальная палитра" : "Загрузка палитры"}</span>
        </div>
      </header>
      <main className="studio">
        <header className="studio-heading">
          <h1>Цветовая студия<span>.</span></h1>
          <p>Соберите палитру из любимых оттенков и цветов с фотографий.</p>
        </header>
        <div className="workspace">
          <section className="panel work-panel" aria-labelledby="work-title">
            <div className="panel-heading">
              <h2 id="work-title">{photoMode ? "Цвет из фото" : "Круговая палитра"}</h2>
              {!photoMode && <span className="count" aria-label="Цветов в палитре">{colors.length}</span>}
            </div>
            <div hidden={photoMode} className="disk-stage">
              <div className="disk-grid" aria-hidden="true" />
              <PaletteDisk colors={colors} selected={selected} onSelect={select} onHover={setHovered} />
            </div>
            <div hidden={!photoMode}><PhotoSampler onSample={select} /></div>
            {!photoMode && <div className="work-footer"><span>{colors.length ? "Нажмите на сектор, чтобы выбрать цвет" : "Сохраните свой цвет или выберите оттенок из исходного набора."}</span></div>}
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
                {colors.includes(selected) && <button className="text-button" disabled={!ready || busy} onClick={() => void save(true)}>Удалить цвет</button>}
              </div>
            </section>
            <section className="panel collection" aria-labelledby="collection-title">
              <div className="panel-heading"><h2 id="collection-title">Коллекция</h2><span className="count">{colors.length}</span></div>
              <div className="swatches">
                {colors.map(color => <button key={color} aria-label={color} aria-pressed={selected === color}
                  title={color} style={{ "--swatch": color } as CSSProperties} onPointerEnter={event => { if (event.pointerType !== "touch") setHovered(color); }} onPointerLeave={() => setHovered(null)} onClick={() => select(color)} />)}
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
