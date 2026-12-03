import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type CSSProperties, type MutableRefObject } from "react";
import { toRgb } from "@/lib/colors";
import type { DeckProjection } from "./TurntableScene";

const turn = 2 * Math.PI;
const resolution = 30;
const waveIntensity = 1.5;
const innerRing = 0.432;
export const sortSpinDuration = 2000;
const sortSpinBoost = 560 * turn / 60000;

function wave(progress: number, time: number, index: number, count: number) {
  const seed = (index + 1) * 2.399963;
  const phase = time * (0.32 + 0.08 * Math.sin(seed)) + seed;
  const ripple = 0.72 * Math.sin(progress * 10 - phase)
    + 0.28 * Math.sin(progress * 18 + phase * 0.6 + seed);
  const swellCycle = time * (0.21 + 0.035 * Math.cos(seed)) + seed * 1.8;
  const swell = Math.pow(0.5 + 0.5 * Math.sin(swellCycle), 14);
  const crest = Math.sin(progress * 6.5 - phase * 0.7);
  const displacement = ripple * 0.022 + crest * swell * 0.085;
  return Math.sin(progress * Math.PI) * displacement * waveIntensity * Math.min(1, turn / count / 0.55);
}

export default function PaletteDisk({ colors, playing, rpm, sortSpinStartedAt, selected, onSelect, onHover, onReorder, projection, label, children }: {
  colors: string[];
  playing: boolean;
  rpm: number;
  sortSpinStartedAt?: number;
  selected: string;
  onSelect: (color: string) => void;
  onHover: (color: string | null) => void;
  onReorder?: (source: string, target: string) => void;
  projection: MutableRefObject<DeckProjection | undefined>;
  label: ReactNode;
  children?: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const rotation = useRef(0);
  const velocity = useRef(0);
  const playback = useRef({ playing, rpm, sortSpinStartedAt });
  useLayoutEffect(() => {
    playback.current = { playing, rpm, sortSpinStartedAt };
  }, [playing, rpm, sortSpinStartedAt]);
  const pointer = useRef<{ x: number; y: number }>();
  const lastHovered = useRef<string | null>(null);
  const drag = useRef<{ pointerId: number; color: string; x: number; y: number; moved: boolean }>();
  const [dragPreview, setDragPreview] = useState<{ color: string; x: number; y: number }>();
  const count = colors.length;

  function sample(x: number, y: number, phase: number) {
    const radius = Math.hypot(x, y);
    if (!count || radius > 1 || radius < innerRing) return null;
    if (count === 1) return colors[0];
    const angle = (Math.atan2(y, x) + Math.PI / 2 - rotation.current + 2 * turn) % turn;
    const step = turn / count;
    const progress = (radius - innerRing) / (1 - innerRing);
    let index = Math.floor(angle / step);
    const start = index * step + wave(progress, phase, index, count);
    const end = (index + 1) * step + wave(progress, phase, (index + 1) % count, count);
    if (angle < start) index--;
    else if (angle >= end) index++;
    return colors[(index + count) % count];
  }
  const sampleRef = useRef(sample);
  const hoverRef = useRef(onHover);
  useEffect(() => {
    sampleRef.current = sample;
    hoverRef.current = onHover;
  });

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !count) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const step = turn / count;
    const mixedColor = colors.reduce((sum, color) => toRgb(color).map((channel, index) => sum[index] + channel), [0, 0, 0])
      .map(channel => Math.round(channel / count)).join(", ");
    let frame = 0;
    let lastTimestamp: number | undefined;


    function render(timestamp: number) {
      if (!canvas || !context || !canvas.width || !canvas.clientWidth) return;
      const radius = canvas.width / 2;
      const elapsed = lastTimestamp === undefined ? 0 : Math.min(50, Math.max(0, timestamp - lastTimestamp));
      lastTimestamp = timestamp;
      time.current = reducedMotion.matches ? 0 : timestamp * waveIntensity / 1250;

      const { playing, rpm, sortSpinStartedAt } = playback.current;
      const target = playing && !drag.current ? rpm * turn / 60000 : 0;
      const spinProgress = sortSpinStartedAt === undefined ? 0 : Math.min(1, Math.max(0, (timestamp - sortSpinStartedAt) / sortSpinDuration));
      const spin = reducedMotion.matches ? 0 : Math.sin(spinProgress * Math.PI) ** 2;
      if (!reducedMotion.matches) {
        velocity.current += (target - velocity.current) * (1 - Math.exp(-elapsed / 140));
        if (drag.current || Math.abs(velocity.current) < .00001) velocity.current = 0;
        rotation.current = (rotation.current + (velocity.current + sortSpinBoost * spin) * elapsed) % turn;
      }

      function trace(index: number, progress: number) {
        const length = radius * (innerRing + (1 - innerRing) * progress);
        const angle = index * step - Math.PI / 2 + rotation.current + wave(progress, time.current, index % count, count);
        context!.lineTo(radius + Math.cos(angle) * length, radius + Math.sin(angle) * length);
      }

      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = colors[0];
      context.beginPath();
      context.arc(radius, radius, radius, 0, turn);
      context.fill();
      colors.forEach((color, index) => {
        const start = index * step - Math.PI / 2 + rotation.current;
        context.beginPath();
        for (let point = 0; point <= resolution; point++) trace(index, point / resolution);
        context.arc(radius, radius, radius, start, start + step);
        for (let point = resolution; point >= 0; point--) trace(index + 1, point / resolution);
        context.closePath();
        context.fillStyle = color;
        context.fill();
      });
      if (spin > .5) {
        // Blend the sectors near peak speed to mimic the blur of a rapidly spinning record.
        context.fillStyle = `rgba(${mixedColor}, ${Math.min(1, (spin - .5) * 2.08) ** 2})`;
        context.beginPath();
        context.arc(radius, radius, radius, 0, turn);
        context.fill();
      }
      if (pointer.current) {
        const next = sampleRef.current(pointer.current.x, pointer.current.y, time.current);
        if (next !== lastHovered.current) {
          lastHovered.current = next;
          hoverRef.current(next);
        }
      }
    }

    function tick(timestamp: number) {
      render(timestamp);
      frame = requestAnimationFrame(tick);
    }

    function updateAnimation() {
      cancelAnimationFrame(frame);
      render(performance.now());
      if (!reducedMotion.matches && canvas!.clientWidth) frame = requestAnimationFrame(tick);
    }

    function resizeCanvas() {
      const size = Math.round(canvas!.clientWidth * Math.min(window.devicePixelRatio, 2));
      if (size && canvas && canvas.width !== size) canvas.width = canvas.height = size;
      updateAnimation();
    }
    resizeCanvas();
    const resize = new ResizeObserver(resizeCanvas);
    resize.observe(canvas);
    reducedMotion.addEventListener("change", updateAnimation);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      reducedMotion.removeEventListener("change", updateAnimation);
    };
  }, [colors, count]);

  function pointAt(event: PointerEvent<HTMLDivElement>) {
    const disk = event.currentTarget;
    const rect = disk.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    const local = projection.current?.recordPoint(event.clientX, event.clientY) ?? { x, y };
    return {
      x: local.x * 2 / disk.offsetWidth,
      y: local.y * 2 / disk.offsetHeight,
    };
  }

  return (
    <div className={onReorder ? "disk disk-reorderable" : "disk"}
      style={{ background: count === 1 ? colors[0] : undefined }}
      onPointerDown={event => {
        if (!onReorder || event.button !== 0 || drag.current) return;
        const point = pointAt(event);
        const color = sample(point.x, point.y, time.current);
        if (!color) return;
        drag.current = { pointerId: event.pointerId, color, x: event.clientX, y: event.clientY, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const point = pointAt(event);
        const current = drag.current;
        if (current?.pointerId === event.pointerId) {
          current.moved ||= Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 6;
          if (current.moved) setDragPreview({ color: current.color, ...point });
        }
        if (event.pointerType === "touch") return;
        pointer.current = point;
        const color = sample(point.x, point.y, time.current);
        if (color !== lastHovered.current) {
          lastHovered.current = color;
          onHover(color);
        }
      }}
      onPointerLeave={() => { pointer.current = undefined; lastHovered.current = null; onHover(null); }}
      onPointerUp={event => {
        if (event.button !== 0) return;
        const current = drag.current;
        if (current && current.pointerId !== event.pointerId) return;
        drag.current = undefined;
        setDragPreview(undefined);
        const point = pointAt(event);
        const color = sample(point.x, point.y, time.current);
        if (current?.moved) {
          if (color) onReorder?.(current.color, color);
        } else if (current || color) onSelect(current?.color ?? color!);
      }}
      onLostPointerCapture={event => {
        if (drag.current?.pointerId !== event.pointerId) return;
        drag.current = undefined;
        setDragPreview(undefined);
      }}>
      {count > 0 && <canvas className="disk-canvas" ref={canvasRef} aria-hidden="true" />}
      <div className="disk-grooves" aria-hidden="true" />
      {dragPreview && <span className="disk-drag-preview" aria-hidden="true" style={{
        background: dragPreview.color,
        left: (dragPreview.x + 1) * 50 + "%",
        top: (dragPreview.y + 1) * 50 + "%",
      }} />}
      <div className="disk-center" style={{ "--label-ink": selected } as CSSProperties}>
        <div className="disk-spindle" aria-hidden="true" />
        {label}
        {children ?? (
          <div className="disk-label-empty">
            <strong>{count > 0 ? selected : "Палитра пуста"}</strong>
          </div>
        )}
      </div>
    </div>
  );
}
