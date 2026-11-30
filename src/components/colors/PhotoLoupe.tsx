import { useLayoutEffect, useRef } from "react";
import type { SampleBounds } from "./PhotoSampler";

const displaySize = 132;
const gap = 18;
const margin = 8;

export default function PhotoLoupe({ source, cursor, sample }: {
  source: HTMLCanvasElement;
  cursor: { x: number; y: number };
  sample: SampleBounds;
}) {
  const preview = useRef<HTMLCanvasElement>(null);
  const extent = Math.max(11, Math.max(sample.width, sample.height) + 8);
  const scale = displaySize / extent;
  const left = Math.floor(sample.x + (sample.width - extent) / 2);
  const top = Math.floor(sample.y + (sample.height - extent) / 2);
  const rightRoom = window.innerWidth - cursor.x;
  const bottomRoom = window.innerHeight - cursor.y;
  const x = rightRoom >= displaySize + gap + margin ? cursor.x + gap : cursor.x - displaySize - gap;
  const y = bottomRoom >= displaySize + 32 + gap + margin ? cursor.y + gap : cursor.y - displaySize - 32 - gap;

  useLayoutEffect(() => {
    const canvas = preview.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, displaySize, displaySize);
    context.imageSmoothingEnabled = false;
    context.drawImage(source, left, top, extent, extent, 0, 0, displaySize, displaySize);
  }, [source, left, top, extent]);

  return (
    <div className="photo-loupe" aria-hidden="true"
      style={{
        left: Math.max(margin, Math.min(x, window.innerWidth - displaySize - margin)),
        top: Math.max(margin, Math.min(y, window.innerHeight - displaySize - 32 - margin)),
      }}>
      <div className="photo-loupe-view">
        <canvas ref={preview} width={displaySize} height={displaySize} />
        <span className="photo-loupe-target" style={{
          left: (sample.x - left) * scale,
          top: (sample.y - top) * scale,
          width: sample.width * scale,
          height: sample.height * scale,
        }} />
      </div>
      <div className="photo-loupe-size">{sample.width} × {sample.height} px</div>
    </div>
  );
}
