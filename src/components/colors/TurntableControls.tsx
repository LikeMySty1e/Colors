import { useEffect, useId, useRef, useState } from "react";
import { sortLabels, type SortMode } from "@/lib/palette-order";

export const recordSpeeds = [100 / 3, 45, 78];
const speedLabels = ["33⅓", "45", "78"];

const sortModes = ["temperature", "complementary", "random", "custom"] as const;
const sortTickLabels: Record<SortMode, string> = {
  temperature: "Холод → тепло",
  complementary: "Комплементарные",
  random: "Случайный",
  custom: "Вручную",
};

export function TurntableSort({ mode, disabled, canShuffle, animate, onAnimate, onChange }: {
  mode: SortMode;
  disabled: boolean;
  canShuffle: boolean;
  animate: boolean;
  onAnimate: (enabled: boolean) => void;
  onChange: (mode: SortMode) => void;
}) {
  const index = sortModes.indexOf(mode);
  const lastIndex = sortModes.length - 1;
  const [position, setPosition] = useState<number>();
  const pointer = useRef<number>();
  const snapFrame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(snapFrame.current), []);

  function choose(next: number) {
    setPosition(undefined);
    if (next !== index) onChange(sortModes[next]);
  }

  function snap(from: number) {
    const to = Math.round(from);
    if (from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      choose(to);
      return;
    }
    const start = performance.now();
    function settle(now: number) {
      const progress = Math.min(1, (now - start) / 160);
      if (progress === 1) {
        choose(to);
      } else {
        setPosition(from + (to - from) * (1 - (1 - progress) ** 3));
        snapFrame.current = requestAnimationFrame(settle);
      }
    }
    setPosition(from);
    snapFrame.current = requestAnimationFrame(settle);
  }

  return (
    <div className="turntable-sort">
      <label htmlFor="turntable-sort">Сортировка</label>
      <div className="turntable-sort-scale">
        <input id="turntable-sort" type="range" min={0} max={lastIndex} step="any"
          value={position ?? index} aria-orientation="vertical" aria-valuetext={sortLabels[mode]}
          disabled={disabled}
          onPointerDown={event => {
            if (event.button !== 0 || pointer.current !== undefined) return;
            cancelAnimationFrame(snapFrame.current);
            pointer.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={event => {
            if (pointer.current !== event.pointerId) return;
            pointer.current = undefined;
            snap(event.currentTarget.valueAsNumber);
          }}
          onLostPointerCapture={event => {
            if (pointer.current !== event.pointerId) return;
            pointer.current = undefined;
            setPosition(undefined);
          }}
          onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            if (pointer.current !== undefined) setPosition(value);
            else choose(Math.round(value));
          }}
          onKeyDown={event => {
            const actions: Record<string, number> = {
              Home: 0, End: lastIndex, ArrowUp: index - 1, ArrowLeft: index - 1,
              ArrowDown: index + 1, ArrowRight: index + 1, PageUp: index - 1, PageDown: index + 1,
            };
            if (!Object.hasOwn(actions, event.key)) return;
            event.preventDefault();
            cancelAnimationFrame(snapFrame.current);
            choose(Math.max(0, Math.min(lastIndex, actions[event.key])));
          }} />
        <div className="turntable-sort-ticks" aria-hidden="true">
          {sortModes.map(sort => <span key={sort} data-active={sort === mode}>
            <span>{sortTickLabels[sort]}</span>
          </span>)}
        </div>
      </div>
      <span className="turntable-sort-current" aria-hidden="true">{sortTickLabels[mode]}</span>
      <label className="turntable-sort-animation">
        <input type="checkbox" role="switch" checked={animate} onChange={event => onAnimate(event.currentTarget.checked)} />
        <span>Анимация</span>
      </label>
      <button className="turntable-shuffle" type="button" disabled={disabled || !canShuffle} hidden={mode !== "random"}
        onClick={() => onChange("random")}>Перемешать</button>
    </div>
  );
}

export function TurntableRivets() {
  const rivetId = useId();
  return (
    <div className="turntable-housing" aria-hidden="true">
      {["top-left", "top-right", "bottom-left", "bottom-right"].map(corner => (
        <svg key={corner} className="turntable-rivet" viewBox="0 0 20 20" fill="none" focusable="false">
          <defs>
            <linearGradient id={rivetId + corner} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
              <stop stopColor="#53525d" />
              <stop offset="1" stopColor="#25262f" />
            </linearGradient>
          </defs>
          <circle cx="10" cy="10.8" r="8.6" fill="#0e0e13" />
          <circle cx="10" cy="9.6" r="8.1" fill={`url(#${rivetId + corner})`} stroke="#54545e" />
          <path d="M4 8.5a6.4 6.4 0 0 1 5.2-5.3" stroke="#aaa8b3" strokeOpacity=".42" strokeLinecap="round" />
          <path d="M7.6 12.2l4.8-4.8" stroke="#15151d" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M8.2 12.7L13 7.9" stroke="#777581" strokeOpacity=".65" strokeWidth=".6" strokeLinecap="round" />
        </svg>
      ))}
    </div>
  );
}

export default function TurntableControls({ playing, speed, disabled, onToggle, onSpeed }: {
  playing: boolean;
  speed: number;
  disabled: boolean;
  onToggle: () => void;
  onSpeed: (speed: number) => void;
}) {
  const surfaceId = useId();
  return (
    <div className="turntable-controls" role="group" aria-label="Управление проигрывателем">
      <button type="button" className="turntable-start" aria-label={playing ? "Остановить пластинку" : "Запустить пластинку"}
        aria-pressed={playing} disabled={disabled} onClick={onToggle}>
        <svg className="turntable-key" viewBox="0 0 54 54" fill="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={surfaceId + "key"} x2=".3" y2="1" gradientUnits="objectBoundingBox">
              <stop stopColor="#494651" />
              <stop offset="1" stopColor="#25252e" />
            </linearGradient>
          </defs>
          <circle cx="27" cy="28" r="25" fill="#101116" stroke="#4c4956" />
          <circle cx="27" cy="28" r="21" fill="#121217" />
          <circle cx="27" cy="25.5" r="20" fill={`url(#${surfaceId}key)`} stroke="#62606e" />
          <path d="M9 22a18.5 18.5 0 0 1 15-14" stroke="#a8a4b1" strokeOpacity=".45" strokeLinecap="round" />
          {playing
            ? <rect x="22" y="22" width="10" height="10" rx="1.5" fill="currentColor" />
            : <path d="M23 20.5 34 27 23 33.5Z" fill="currentColor" />}
          <circle className="turntable-led" cx="27" cy="42" r="2" />
        </svg>
        <span>START / STOP</span>
      </button>
      <label className="turntable-speed">
        <svg className="turntable-dial" viewBox="0 0 100 100" fill="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={surfaceId + "dial"} x2=".35" y2="1" gradientUnits="objectBoundingBox">
              <stop stopColor="#474550" />
              <stop offset="1" stopColor="#292832" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="51.5" r="47" fill="#0e0f14" stroke="#494752" />
          <circle cx="50" cy="49" r="46" fill="#191a20" stroke="#595762" />
          <path d="M13 32l5 2.5M50 8v6m37 18-5 2.5" stroke="#85818f" strokeWidth="2" strokeLinecap="round" />
          <circle cx="50" cy="54" r="32" fill="#111117" stroke="#111116" strokeWidth="2" />
          <circle cx="50" cy="50" r="32" fill={`url(#${surfaceId}dial)`} stroke="#656272" strokeWidth="1.5" />
          <circle cx="50" cy="50" r="26" stroke="#202027" />
          <path d="M21 45a29 29 0 0 1 25-24" stroke="#a5a2af" strokeOpacity=".44" strokeLinecap="round" />
          <path className="turntable-dial-marker" data-speed={speed} d="M50 25v10"
            stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <span className="turntable-speed-text">
          Скорость
          <strong>{speedLabels[speed]} <span>об/мин</span></strong>
        </span>
        <input type="range" min={0} max={2} step={1} value={speed} aria-label="Скорость пластинки"
          aria-valuetext={speedLabels[speed] + " оборотов в минуту"} onChange={event => onSpeed(+event.currentTarget.value)} />
      </label>
    </div>
  );
}
