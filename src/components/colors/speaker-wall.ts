import { CanvasTexture, SRGBColorSpace } from "three";

const width = 768;
const height = 104;
const spectrumResolution = 2;

function layer(resolution = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = width * resolution;
  canvas.height = height * resolution;
  const paint = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { paint, texture };
}

export function createSpeakerWall(maxAnisotropy: number) {
  const grille = layer();
  grille.paint.fillStyle = "#292827";
  grille.paint.fillRect(0, 0, width, height);
  for (let y = 1; y < height; y += 3) {
    for (let x = (y % 2) * 2; x < width; x += 4) {
      grille.paint.fillStyle = "#4c4945";
      grille.paint.fillRect(x, y + 1, 2, 1);
      grille.paint.fillStyle = "#121212";
      grille.paint.fillRect(x, y, 2, 1);
    }
  }
  const shading = grille.paint.createLinearGradient(0, 0, 0, height);
  shading.addColorStop(0, "#0008");
  shading.addColorStop(.24, "#0000");
  shading.addColorStop(.72, "#0001");
  shading.addColorStop(1, "#0009");
  grille.paint.fillStyle = shading;
  grille.paint.fillRect(0, 0, width, height);

  const spectrum = layer(spectrumResolution);
  spectrum.texture.anisotropy = Math.min(8, maxAnisotropy);

  function draw(colors: string[], time?: number) {
    const paint = spectrum.paint;
    paint.fillStyle = "#000";
    paint.fillRect(0, 0, paint.canvas.width, paint.canvas.height);
    if (time !== undefined && colors.length) {
      const count = Math.max(108, colors.length);
      const rows = 15;
      const pitch = (width - 72) / count;
      const segmentWidth = Math.max(1, Math.round(pitch * .66 * spectrumResolution));
      const segmentHeight = Math.round(2.7 * spectrumResolution);
      for (let index = 0; index < count; index++) {
        const x = index / (count - 1);
        const envelope = .66 + .14 * Math.cos(x * 12 - time * 1.8);
        const pulse = .29 * Math.sin(x * 31 + time * 4.1)
          + .18 * Math.sin(x * 71 - time * 5.7)
          + .08 * Math.sin(index * 2.4 + time * 9.2);
        const levels = Math.max(2, Math.min(rows, Math.round((envelope + pulse) * rows)));
        const left = Math.round((36 + index * pitch) * spectrumResolution);
        paint.fillStyle = colors[Math.floor(index * colors.length / count)];
        for (let row = 0; row < levels; row++) {
          paint.globalAlpha = .52 + .46 * (row / levels);
          paint.fillRect(left, (88 - row * 5) * spectrumResolution, segmentWidth, segmentHeight);
        }
      }
      paint.globalAlpha = 1;
    }
    spectrum.texture.needsUpdate = true;
  }

  draw([]);
  return { map: grille.texture, emissiveMap: spectrum.texture, draw };
}
