import { useEffect, useRef, type PointerEvent } from "react";

const turn = 2 * Math.PI;
const resolution = 30;
const innerRing = 0.42;

function wave(progress: number, time: number, index: number, count: number) {
  const seed = (index + 1) * 2.399963;
  const speed = 0.62 + 0.17 * Math.sin(seed);
  const phase = time * speed + seed;
  const ripple = 0.55 * Math.sin(progress * 12 - phase)
    + 0.30 * Math.sin(progress * 21 + phase * 0.71 + seed)
    + 0.15 * Math.sin(progress * 34 - phase * 1.19 + seed * 2);
  return Math.sin(progress * Math.PI) * ripple * Math.min(0.055, turn / count * 0.14);
}

export default function PaletteDisk({ colors, selected, onSelect, onHover }: {
  colors: string[];
  selected: string;
  onSelect: (color: string) => void;
  onHover: (color: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const pointer = useRef<{ x: number; y: number }>();
  const lastHovered = useRef<string | null>(null);
  const count = colors.length;

  function sample(x: number, y: number, phase: number) {
    const radius = Math.hypot(x, y);
    if (!count || radius > 1 || radius < innerRing) return null;
    if (count === 1) return colors[0];
    const angle = (Math.atan2(y, x) + Math.PI / 2 + turn) % turn;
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

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || count < 2) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const step = turn / count;
    let frame = 0;


    function render(timestamp: number) {
      if (!canvas || !context || !canvas.width || !canvas.clientWidth) return;
      const radius = canvas.width / 2;
      time.current = reducedMotion.matches ? 0 : timestamp / 1250;

      function trace(index: number, progress: number) {
        const length = radius * (innerRing + (1 - innerRing) * progress);
        const angle = index * step - Math.PI / 2 + wave(progress, time.current, index % count, count);
        context!.lineTo(radius + Math.cos(angle) * length, radius + Math.sin(angle) * length);
      }

      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = colors[0];
      context.beginPath();
      context.arc(radius, radius, radius, 0, turn);
      context.fill();
      colors.forEach((color, index) => {
        const start = index * step - Math.PI / 2;
        context.beginPath();
        for (let point = 0; point <= resolution; point++) trace(index, point / resolution);
        context.arc(radius, radius, radius, start, start + step);
        for (let point = resolution; point >= 0; point--) trace(index + 1, point / resolution);
        context.closePath();
        context.fillStyle = color;
        context.fill();
      });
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

    const resize = new ResizeObserver(() => {
      const size = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio, 2));
      if (size) canvas.width = canvas.height = size;
      updateAnimation();
    });
    resize.observe(canvas);
    reducedMotion.addEventListener("change", updateAnimation);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      reducedMotion.removeEventListener("change", updateAnimation);
    };
  }, [colors, count]);

  function pointAt(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * 2 - 1,
      y: (event.clientY - rect.top) / rect.height * 2 - 1,
    };
  }

  return (
    <div className="disk-rim">
      <div className="disk" style={{ background: count === 1 ? colors[0] : undefined }}
        onPointerMove={event => {
          if (event.pointerType === "touch") return;
          pointer.current = pointAt(event);
          const color = sample(pointer.current.x, pointer.current.y, time.current);
          if (color !== lastHovered.current) {
            lastHovered.current = color;
            onHover(color);
          }
        }}
        onPointerLeave={() => { pointer.current = undefined; lastHovered.current = null; onHover(null); }}
        onPointerUp={event => {
          if (event.button !== 0) return;
          const point = pointAt(event);
          const color = sample(point.x, point.y, time.current);
          if (color) onSelect(color);
        }}>
        {count > 1 && <canvas className="disk-canvas" ref={canvasRef} aria-hidden="true" />}
        <div className="disk-center">
          {count > 0 ? <>
            <span className="disk-chip" style={{ background: selected }} />
            <strong>{selected}</strong>
            <span className="disk-caption">Активный цвет</span>
          </> : <span className="disk-caption">Палитра пуста</span>}
        </div>
      </div>
    </div>
  );
}
