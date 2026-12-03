"use client";

import Link from "next/link";
import { flushSync } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { defaultColor, normalizeHex, toRgb } from "@/lib/colors";
import { deleteCollection, firstCollection, readCollections, saveCollection, type Collection, type PaletteColor } from "@/lib/palette-db";
import { forgetPaletteOrder, initialOrder, moveColor, orderColors, readPaletteOrder, shuffleColors, storePaletteOrder, type PaletteOrder, type SortMode } from "@/lib/palette-order";
import { loadSpotifyApi } from "@/lib/spotify-embed";
import ColorDetails from "./ColorDetails";
import PaletteDisk, { sortSpinDuration } from "./PaletteDisk";
import PhotoSampler from "./PhotoSampler";
import RecordLabel from "./RecordLabel";
import RecordShelf from "./RecordShelf";
import RecordThumbnail from "./RecordThumbnail";
import SpotifyTrackPanel, { type SpotifyPlayback } from "./SpotifyTrackPanel";
import TurntableControls, { recordSpeeds, TurntableRivets, TurntableSort } from "./TurntableControls";
import TurntableScene, { tonearmCueDuration, type DeckProjection } from "./TurntableScene";

type ShelfForeground = { frame: CSSProperties; records: { id: string; style: CSSProperties }[] };
const sortAnimationStorageKey = "colors-studio:sort-animation";

function currentColorDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function DeleteButton({ disabled, onDelete }: { disabled: boolean; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <button type="button" className="text-button heading-action" disabled={disabled}
      onBlur={() => setConfirming(false)}
      onKeyDown={event => {
        if (event.key === "Escape") setConfirming(false);
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
      }}
      onClick={() => {
        setConfirming(!confirming);
        if (confirming) onDelete();
      }}>
      {confirming ? "Точно?" : "Удалить"}
    </button>
  );
}

export default function ColorStudio({ initialPhotoMode = false }: { initialPhotoMode?: boolean }) {
  const [collections, setCollections] = useState([firstCollection]);
  const [activeId, setActiveId] = useState(firstCollection.id);
  const [phase, setPhase] = useState<"out" | "in">();
  const switching = useRef(false);
  const deletedRecords = useRef(new Set<string>());
  const [foreground, setForeground] = useState<ShelfForeground>();
  const outgoingAnimation = useRef<Animation>();
  const seatingAnimation = useRef<Animation>();
  const recordMotion = useRef<HTMLDivElement>(null);
  const deckProjection = useRef<DeckProjection>();
  const [viewButtonMount, setViewButtonMount] = useState<HTMLDivElement | null>(null);
  const studioRef = useRef<HTMLDivElement>(null);
  const active = collections.find(collection => collection.id === activeId) ?? firstCollection;
  const colors = active.colors;
  const [selected, setSelected] = useState(defaultColor);
  const [draft, setDraft] = useState(defaultColor);
  const [playing, setPlaying] = useState(false);
  const [cueing, setCueing] = useState(false);
  const handleSpotifyPlayback = useCallback((active: boolean) => {
    setPlaying(active);
    if (active) setCueing(false);
  }, []);
  const handleSpotifyStartFailed = useCallback(() => setCueing(false), []);
  const spotifyPlayback = useRef<SpotifyPlayback>(null);
  const [spotifyDisplay, setSpotifyDisplay] = useState<HTMLDivElement | null>(null);
  const [spotifyExpanded, setSpotifyExpanded] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [photoMode, setPhotoMode] = useState(initialPhotoMode);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [orders, setOrders] = useState<Record<string, PaletteOrder>>({});
  const order = orders[activeId] ?? initialOrder;
  const [sortSpinStartedAt, setSortSpinStartedAt] = useState<number>();
  const [sortChoice, setSortChoice] = useState<SortMode>();
  const [sortAnimation, setSortAnimation] = useState(true);
  const pendingSort = useRef<SortMode>();
  const sortTimers = useRef<number[]>([]);
  const sorting = sortSpinStartedAt !== undefined;
  const draggedSwatch = useRef<string>();
  const paletteHex = useMemo(() => orderColors(colors.map(color => color.hex), order), [colors, order]);
  const colorsByHex = useMemo(() => new Map(colors.map(color => [color.hex, color])), [colors]);
  const canReorder = colors.length > 1;
  const selectedColor = colors.find(color => color.hex === selected);
  const [red, green, blue] = toRgb(selected);

  useEffect(() => () => {
    sortTimers.current.forEach(timer => window.clearTimeout(timer));
  }, []);

  useEffect(() => {
    let mounted = true;
    try { setSortAnimation(localStorage.getItem(sortAnimationStorageKey) !== "off"); } catch { /* The preference remains available in memory. */ }
    readCollections().then(saved => {
      if (!mounted) return;
      let id: string | null = null;
      try { id = localStorage.getItem("colors-studio:active-record"); } catch { /* The active record remains available in memory. */ }
      const record = saved.find(collection => collection.id === id) ?? saved[0];
      if (saved.some(collection => collection.spotifyTrackId)) void loadSpotifyApi().catch(() => undefined);
      setOrders(Object.fromEntries(saved.map(collection => [collection.id, readPaletteOrder(collection.id)])));
      setCollections(saved);
      setActiveId(record.id);
    setPlaying(false);
      setSelected(record.colors[0]?.hex ?? defaultColor);
      setDraft(record.colors[0]?.hex ?? defaultColor);
      setReady(true);
    }).catch(() => {
      if (mounted) setStorageError(true);
    });
    return () => { mounted = false; };
  }, []);

  function updateOrder(next: PaletteOrder) {
    setOrders(previous => ({ ...previous, [activeId]: next }));
    storePaletteOrder(activeId, next);
  }

  function replaceCollection(record: Collection) {
    if (deletedRecords.current.has(record.id)) return;
    setCollections(previous => previous.some(collection => collection.id === record.id)
      ? previous.map(collection => collection.id === record.id ? record : collection)
      : [record, ...previous]);
  }

  function activate(record: Collection, keepPhotoMode = false) {
    stopSpotify();
    setSpotifyExpanded(false);
    setActiveId(record.id);
    setPlaying(false);
    select(record.colors[0]?.hex ?? defaultColor);
    setHovered(null);
    if (!keepPhotoMode) setPhotoMode(false);
    try { localStorage.setItem("colors-studio:active-record", record.id); } catch { /* The active record remains available in memory. */ }
  }

  function animateRecord(id: string, incoming: boolean) {
    const disk = recordMotion.current;
    const shelf = studioRef.current?.querySelector('[data-record="' + CSS.escape(id) + '"] .shelf-mini');
    if (!disk || !shelf || !disk.clientWidth) return;
    const from = disk.getBoundingClientRect();
    const to = shelf.getBoundingClientRect();
    const x = to.left + to.width / 2 - from.left - from.width / 2;
    const y = to.top + to.height / 2 - from.top - from.height / 2;
    const shelfScale = to.width / from.width;
    const direction = x < 0 ? 1 : -1;
    const raised = Math.max(20, from.width * 0.075);
    const shelfBounds = shelf.closest(".shelf-records")?.getBoundingClientRect();
    const shelfBesideDisk = shelfBounds && shelfBounds.right <= from.left;
    const clearance = to.width * .6 + 8;
    const pullX = shelfBesideDisk
      ? shelfBounds.right - (from.left + from.width / 2) + clearance
      : x + direction * 38;
    const pullY = shelfBounds && !shelfBesideDisk
      ? shelfBounds.bottom - (from.top + from.height / 2) + clearance
      : y - 36;

    function pose(offset: number, left: number, top: number, scale: number, tilt: number, turn: number, shadow: number, easing: string): Keyframe {
      const local = deckProjection.current?.toLocal(left, top) ?? { x: left, y: top };
      return {
        offset,
        transform: `perspective(900px) translate3d(${local.x}px, ${local.y}px, 0) rotateX(${tilt}deg) rotateZ(${turn * direction}deg) scale(${scale})`,
        filter: `drop-shadow(0 ${shadow / 2}px ${shadow}px rgb(0 0 0 / 48%))`,
        easing,
      };
    }

    const flightEnd = .76;
    const frames = incoming ? [
      pose(0, x, y, shelfScale, 0, 0, 0, "ease-out"),
      pose(.13, x + direction * 16, y - 12, shelfScale, 4, -2, 4, "ease-in"),
      pose(.36, pullX, pullY, shelfScale * 1.06, 15, -7, 11, "ease-in-out"),
      pose(.67, x * .26, y * .21 - raised, .84, 15, 5, 23, "ease-out"),
      pose(.89, 0, -raised * .23, 1, 4, -1, 12, "ease-in"),
      pose(1, 0, 0, 1, 0, 0, 0, "linear"),
    ] : [
      pose(0, 0, 0, 1, 0, 0, 0, "cubic-bezier(.35,0,.35,1)"),
      pose(.17 / flightEnd, 0, -raised * .72, .99, 2, 0, 16, "ease-in"),
      pose(.34 / flightEnd, x * .2, y * .14 - raised, .84, 17, -6, 24, "linear"),
      pose(.61 / flightEnd, x + direction * 24, y - 29, shelfScale * 1.24, 13, 5, 12, "ease-out"),
      pose(1, x + direction * 9, y - 20, shelfScale * 1.07, 0, 0, 8, "linear"),
    ];
    return disk.animate(frames, { duration: incoming ? 880 : 1030 * flightEnd, fill: "both" });
  }

  function captureShelfForeground(id: string): ShelfForeground | undefined {
    const studio = studioRef.current;
    const shelf = studio?.querySelector(".shelf-records");
    const slot = shelf?.querySelector('[data-record="' + CSS.escape(id) + '"]');
    if (!studio || !shelf || !slot) return;
    const origin = studio.getBoundingClientRect();
    const frame = shelf.getBoundingClientRect();
    const records: { id: string; style: CSSProperties }[] = [];
    // The following records sit in front of the slot during both transfers.
    for (let row = slot.nextElementSibling; row; row = row.nextElementSibling) {
      const disc = row.querySelector(".shelf-mini");
      if (!disc) continue;
      const bounds = disc.getBoundingClientRect();
      if (bounds.bottom <= frame.top || bounds.top >= frame.bottom ||
          bounds.right <= frame.left || bounds.left >= frame.right) continue;
      const style = getComputedStyle(disc);
      records.push({ id: row.getAttribute("data-record") ?? "", style: {
        left: bounds.left - frame.left,
        top: bounds.top - frame.top,
        width: bounds.width,
        height: bounds.height,
        background: style.background,
        borderColor: style.borderColor,
        boxShadow: style.boxShadow,
      } });
    }
    return {
      frame: { left: frame.left - origin.left, top: frame.top - origin.top, width: frame.width, height: frame.height },
      records,
    };
  }

  function seatRecord(id: string) {
    const disk = recordMotion.current;
    const slot = studioRef.current?.querySelector('[data-record="' + CSS.escape(id) + '"] .shelf-mini');
    if (!disk || !slot) return;
    const arriving = disk.getBoundingClientRect();
    const resting = slot.getBoundingClientRect();
    if (!resting.width) return;
    const left = arriving.left + arriving.width / 2 - resting.left - resting.width / 2;
    const top = arriving.top + arriving.height / 2 - resting.top - resting.height / 2;
    disk.style.visibility = "hidden";
    return slot.animate([
      { visibility: "visible", translate: `${left}px ${top}px`, scale: arriving.width / resting.width, easing: "ease-in-out" },
      { offset: .33, visibility: "visible", translate: `${left * .9}px ${top * .85}px`, scale: 1.06, easing: "cubic-bezier(.38,0,.24,1)" },
      { visibility: "visible", translate: "0 0", scale: 1 },
    ], { duration: 247, fill: "both" });
  }

  useLayoutEffect(() => {
    if (phase !== "in") return;
    // Keep the old record at the shelf until the replacement has committed.
    outgoingAnimation.current?.cancel();
    outgoingAnimation.current = undefined;
    seatingAnimation.current?.cancel();
    seatingAnimation.current = undefined;
    if (recordMotion.current) recordMotion.current.style.visibility = "";
    setForeground(captureShelfForeground(activeId));
    const animation = animateRecord(activeId, true);
    const complete = () => {
      setForeground(undefined);
      switching.current = false;
      setPhase(undefined);
    };
    if (!animation) {
      complete();
      return;
    }
    void animation.finished.then(() => {
      animation.cancel();
      complete();
    }).catch(() => {});
    return () => animation.cancel();
  }, [activeId, phase]);

  async function switchRecord(record: Collection) {
    if (record.id === activeId || switching.current) return;
    cancelSortSpin();
    stopSpotify();
    setPlaying(false);
    if (photoMode || deckProjection.current?.faceVisible === false || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      activate(record, photoMode);
      return;
    }
    switching.current = true;
    setForeground(captureShelfForeground(activeId));
    setPhase("out");
    const animation = animateRecord(activeId, false);
    outgoingAnimation.current = animation;
    await animation?.finished.catch(() => {});
    if (animation) {
      seatingAnimation.current = seatRecord(activeId);
      setForeground(undefined);
      await seatingAnimation.current?.finished.catch(() => {});
    }
    activate(record);
    setPhase("in");
  }

  async function createRecord(hexes: string[] = [], photo?: Blob) {
    if (!ready || busy || switching.current) return;
    setBusy(true);
    try {
      const date = currentColorDate();
      const record = {
        id: crypto.randomUUID(),
        name: (hexes.length ? "Контрастная коллекция " : "Коллекция ") + (collections.length + 1),
        colors: hexes.map(hex => ({ hex, note: "", date })),
      };
      const saved = await saveCollection(record.id, current => current, record, photo);
      flushSync(() => replaceCollection(saved));
      await switchRecord(record);
    } catch {
      setMessage("Не удалось создать коллекцию.");
    } finally {
      setBusy(false);
    }
  }

  async function removeRecord() {
    if (!ready || busy || switching.current) return;
    cancelSortSpin();
    switching.current = true;
    setBusy(true);
    try {
      const result = await deleteCollection(activeId);
      stopSpotify();
      setPlaying(false);
      deletedRecords.current.add(activeId);
      forgetPaletteOrder(activeId);
      setOrders(previous => {
        const remaining = { ...previous };
        delete remaining[activeId];
        return remaining;
      });

      const reducedMotion = deckProjection.current?.faceVisible === false || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reducedMotion) {
        flushSync(() => {
          setPhotoMode(false);
          setPhase("out");
        });
        const disk = recordMotion.current;
        if (disk) {
          const distance = window.innerHeight - disk.getBoundingClientRect().top + 36;
          const end = deckProjection.current?.toLocal(0, distance) ?? { x: 0, y: distance };
          const animation = disk.animate([
            { transform: "translateY(0)", easing: "cubic-bezier(.36,0,.7,1)" },
            { transform: `translate(${end.x}px, ${end.y}px)` },
          ], { duration: 540, fill: "both" });
          outgoingAnimation.current = animation;
          await animation.finished.catch(() => {});
        }
      }

      setCollections(result.collections);
      activate(result.next);
      if (reducedMotion) switching.current = false;
      else setPhase("in");
    } catch {
      switching.current = false;
      setPhase(undefined);
      setMessage("Не удалось удалить коллекцию.");
    } finally {
      setBusy(false);
    }
  }

  async function renameRecord(name: string) {
    try {
      replaceCollection(await saveCollection(activeId, record => ({ ...record, name })));
    } catch {
      setMessage("Не удалось сохранить название.");
    }
  }

  function changeSort(mode: SortMode) {
    if (mode === "random") {
      updateOrder({ ...order, mode, random: shuffleColors(paletteHex) });
    } else {
      updateOrder({ ...order, mode, custom: order.custom.length ? order.custom : paletteHex });
    }
  }

  function cancelSortSpin() {
    sortTimers.current.forEach(timer => window.clearTimeout(timer));
    sortTimers.current = [];
    pendingSort.current = undefined;
    setSortChoice(undefined);
    setSortSpinStartedAt(undefined);
  }

  function requestSort(mode: SortMode) {
    if (sortTimers.current.length) {
      if (pendingSort.current !== undefined) {
        pendingSort.current = mode;
        setSortChoice(mode);
      }
      return;
    }
    if (!sortAnimation || !canReorder || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      changeSort(mode);
      return;
    }

    pendingSort.current = mode;
    setSortChoice(mode);
    setSortSpinStartedAt(performance.now());
    sortTimers.current = [
      window.setTimeout(() => {
        if (pendingSort.current !== undefined) changeSort(pendingSort.current);
        pendingSort.current = undefined;
        setSortChoice(undefined);
      }, sortSpinDuration / 2),
      window.setTimeout(cancelSortSpin, sortSpinDuration),
    ];
  }

  function toggleSortAnimation(enabled: boolean) {
    setSortAnimation(enabled);
    try { localStorage.setItem(sortAnimationStorageKey, enabled ? "on" : "off"); } catch { /* The preference remains available in memory. */ }
    if (!enabled) {
      const mode = pendingSort.current;
      cancelSortSpin();
      if (mode !== undefined) changeSort(mode);
    }
  }

  function reorder(source: string, target: string) {
    if (!canReorder || sortTimers.current.length) return;
    const next = moveColor(paletteHex, source, target);
    if (next === paletteHex) return;
    updateOrder({ ...order, mode: "custom", custom: next });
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
    const date = currentColorDate();
    setBusy(true);
    try {
      replaceCollection(await saveCollection(activeId, record => ({
        ...record,
        colors: remove ? record.colors.filter(item => item.hex !== color)
          : record.colors.some(item => item.hex === color) ? record.colors
            : [...record.colors, { hex: color, note: "", date }],
      })));
      if (!remove) select(color);
      else if (colors.length === 1 && !active.spotifyTrackId) setPlaying(false);
      setMessage(remove ? "Цвет удалён" : colors.some(item => item.hex === color) ? "Цвет уже в палитре" : "Цвет сохранён");
    } catch {
      setMessage("Не удалось обновить палитру.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails(color: PaletteColor) {
    if (deletedRecords.current.has(activeId)) return;
    try {
      replaceCollection(await saveCollection(activeId, record => ({
        ...record,
        colors: record.colors.map(item => item.hex === color.hex ? color : item),
      })));
      setMessage("Детали сохранены");
    } catch {
      if (!deletedRecords.current.has(activeId)) setMessage("Не удалось сохранить детали.");
    }
  }

  function stopSpotify() {
    spotifyPlayback.current?.stop();
    setCueing(false);
  }

  function togglePlayback() {
    if (playing || cueing) {
      stopSpotify();
      setPlaying(false);
      return;
    }
    if (active.spotifyTrackId) {
      const delay = deckProjection.current?.hasTonearm && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? tonearmCueDuration : 0;
      const start = spotifyPlayback.current?.start(delay);
      setCueing(start === "queued" || start === "sent");
      setMessage(start === "unavailable" || !start ? "Запустите трек в открытом плеере Spotify." : "");
      return;
    }
    setMessage("");
    setPlaying(true);
  }

  async function attachSpotifyTrack(trackId?: string) {
    if (!ready || busy || switching.current) return false;
    setBusy(true);
    try {
      replaceCollection(await saveCollection(activeId, record => ({ ...record, spotifyTrackId: trackId })));
      stopSpotify();
      setPlaying(false);
      return true;
    } catch {
      return false;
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
    <div ref={studioRef} className={photoMode ? "color-studio" : "color-studio palette-view"} style={{ "--interface-color": hovered ?? selected } as CSSProperties}>
      {foreground && foreground.records.length > 0 && (
        <div className="shelf-flight-foreground" style={foreground.frame} aria-hidden="true">
          {foreground.records.map(({ id, style }) => <span key={id} className="shelf-mini" style={style} />)}
        </div>
      )}
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand" aria-labelledby="brand-name" aria-describedby="brand-tagline">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-copy">
              <span id="brand-name" className="brand-name"><span className="brand-waxes">Waxes</span>{" "}
                <span className="brand-and">and</span>{" "}<span className="brand-colors">Colors</span></span>
              <span id="brand-tagline" className="brand-tagline">Упс, я уронил пластинку в <span>воспоминания</span></span>
            </span>
          </Link>
          <nav className="segments" aria-label="Рабочая область">
            <button onClick={() => setPhotoMode(false)} aria-pressed={!photoMode}>Палитра</button>
            <button onClick={() => { cancelSortSpin(); stopSpotify(); setSpotifyExpanded(false); setPlaying(false); setPhotoMode(true); setHovered(null); }} aria-pressed={photoMode}>Из фото</button>
          </nav>
          <span className="storage"><i />{storageError ? "Хранилище недоступно" : ready ? "Локальная палитра" : "Загрузка палитры"}</span>
        </div>
      </header>
      <main className="studio">
        <div className="workspace">
          <div className="collection-column">
            <RecordShelf hiddenPreviews={foreground?.records.map(record => record.id)} collections={collections} orders={orders} active={activeId} busy={!ready || busy || Boolean(phase)}
              onCreate={() => void createRecord()} onSelect={id => {
                const record = collections.find(collection => collection.id === id);
                if (record) void switchRecord(record);
              }} />
            <div className="turntable-view-mount" ref={setViewButtonMount} />
          </div>
          <div className="work-area">
            <section className={["work-panel", photoMode && "panel", phase && "record-transferring"].filter(Boolean).join(" ")}
              aria-label={photoMode ? "Цвет из фото" : "Проигрыватель"}>
              {photoMode && <div className="panel-heading"><h2>Цвет из фото</h2></div>}
              <TurntableScene hidden={photoMode} restored={ready || storageError} locked={Boolean(phase)} projection={deckProjection} viewButtonMount={viewButtonMount}
                playing={playing && Boolean(active.spotifyTrackId)} needleDown={Boolean(active.spotifyTrackId) && (playing || cueing)} colors={paletteHex}>
                <div className="disk-stage">
                  <div className="disk-grid" aria-hidden="true" />
                  <TurntableRivets />
                  <div className="spotify-deck-mount" ref={setSpotifyDisplay} />
                  <TurntableSort key={activeId} mode={sortChoice ?? order.mode} disabled={!ready || busy || Boolean(phase) || (sorting && sortChoice === undefined)}
                    canShuffle={canReorder} animate={sortAnimation} onAnimate={toggleSortAnimation} onChange={requestSort} />
                  <div className="turntable-arm" hidden aria-hidden="true"><i /><span /></div>
                  <div className="turntable-platter">
                    <div className="record-motion" ref={recordMotion}>
                      <PaletteDisk key={activeId} playing={playing && !phase && !photoMode} rpm={recordSpeeds[speed]} sortSpinStartedAt={sortSpinStartedAt}
                        colors={paletteHex} selected={selected} onSelect={select} onHover={setHovered} onReorder={canReorder && !sorting ? reorder : undefined}
                        projection={deckProjection}
                        label={<RecordLabel name={active.name} onRename={name => void renameRecord(name)} />}>
                        {selectedColor && <ColorDetails key={selectedColor.hex} color={selectedColor} onSave={saveDetails} />}
                      </PaletteDisk>
                    </div>
                  </div>
                  <TurntableControls playing={playing} starting={cueing} speed={speed} disabled={(!colors.length && !active.spotifyTrackId) || Boolean(phase)}
                    onToggle={togglePlayback} onSpeed={setSpeed} />
                </div>
              </TurntableScene>
              <div hidden={!photoMode}><PhotoSampler key={activeId} collectionId={activeId} enabled={photoMode && ready} busy={busy || Boolean(phase)} onSample={select} onCreateCollection={(hexes, photo) => void createRecord(hexes, photo)} /></div>
            </section>
            {!photoMode && <div className="work-footer"><span>{canReorder ? "Нажмите на сектор, чтобы выбрать цвет, или перетащите его" : colors.length ? "Нажмите на сектор, чтобы выбрать цвет" : "Выберите оттенок справа и сохраните его."}</span></div>}
          </div>
          <aside className="sidebar">
            <section className="panel inspector" aria-labelledby="color-title">
              <div className="panel-heading">
                <h2 id="color-title">Активный цвет</h2>
                {selectedColor && <DeleteButton key={`${activeId}:${selectedColor.hex}`}
                  disabled={!ready || busy || Boolean(phase)} onDelete={() => void save(true)} />}
              </div>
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
              </div>
            </section>
            <section className="panel collection" aria-labelledby="collection-title">
              <div className="panel-heading">
                <h2 id="collection-title">Коллекция</h2><span className="count">{colors.length}</span>
                <DeleteButton key={activeId} disabled={!ready || busy || Boolean(phase)} onDelete={() => void removeRecord()} />
              </div>
              <div className="swatches">
                {paletteHex.map((color, index) => {
                  const details = colorsByHex.get(color);
                  return <button key={color} aria-label={color} aria-pressed={selected === color}
                    title={[color, details?.note, details?.date].filter(Boolean).join(" · ")}
                    style={{ "--swatch": color } as CSSProperties}
                    draggable={!photoMode && canReorder && !sorting}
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
            {!photoMode && <SpotifyTrackPanel key={activeId + ":" + (active.spotifyTrackId ?? "")}
              ref={spotifyPlayback} displayHost={spotifyDisplay} playing={playing} trackId={active.spotifyTrackId} busy={!ready || busy || Boolean(phase)}
              expanded={spotifyExpanded} setExpanded={setSpotifyExpanded} onSave={attachSpotifyTrack}
              onPlayback={handleSpotifyPlayback} onStartFailed={handleSpotifyStartFailed} />}
            {photoMode && (
              <section className="panel collection photo-record-preview" aria-labelledby="photo-record-title">
                <div className="panel-heading"><h2 id="photo-record-title">{active.name}</h2></div>
                <RecordThumbnail colors={paletteHex} standalone />
              </section>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
