import { toHex } from "./colors";

export function contrastColors(source: HTMLCanvasElement): string[] {
  const scale = Math.min(1, 128 / Math.max(source.width, source.height));
  const preview = document.createElement("canvas");
  preview.width = Math.max(1, Math.round(source.width * scale));
  preview.height = Math.max(1, Math.round(source.height * scale));
  const context = preview.getContext("2d");
  if (!context) return [];
  context.imageSmoothingEnabled = false;
  context.drawImage(source, 0, 0, preview.width, preview.height);
  const { data } = context.getImageData(0, 0, preview.width, preview.height);
  const bins = new Map<number, { red: number; green: number; blue: number; count: number }>();
  let total = 0;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] < 128) continue;
    const red = data[index], green = data[index + 1], blue = data[index + 2];
    const key = ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4);
    const bin = bins.get(key) ?? { red: 0, green: 0, blue: 0, count: 0 };
    bin.red += red;
    bin.green += green;
    bin.blue += blue;
    bin.count++;
    bins.set(key, bin);
    total++;
  }

  const ranked = [...bins.values()].sort((a, b) => b.count - a.count);
  const threshold = Math.min(total * .002, (ranked[0]?.count ?? 0) * .14);
  const candidates = ranked.filter(bin => bin.count >= threshold).map(bin => ({
    red: bin.red / bin.count, green: bin.green / bin.count, blue: bin.blue / bin.count,
  }));
  type Sample = typeof candidates[number];
  const distance = (a: Sample, b: Sample) => {
    const redMean = (a.red + b.red) / 512;
    return (2 + redMean) * (a.red - b.red) ** 2 + 4 * (a.green - b.green) ** 2
      + (3 - redMean) * (a.blue - b.blue) ** 2;
  };

  const first = candidates.shift();
  if (!first) return [];
  const selected = [first];
  while (selected.length < 5 && candidates.length) {
    let bestIndex = -1;
    let bestDistance = 36 ** 2;
    candidates.forEach((candidate, index) => {
      const separation = Math.min(...selected.map(color => distance(color, candidate)));
      if (separation > bestDistance) {
        bestIndex = index;
        bestDistance = separation;
      }
    });
    if (bestIndex < 0) break;
    selected.push(candidates.splice(bestIndex, 1)[0]);
  }
  return selected.map(({ red, green, blue }) => toHex(red, green, blue));
}
