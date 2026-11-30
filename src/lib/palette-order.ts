import { toRgb } from "./colors";

export const sortLabels = {
  temperature: "От холодного к тёплому",
  complementary: "Комплементарные цвета",
  random: "Случайный",
  custom: "Пользовательский",
};

export type SortMode = keyof typeof sortLabels;
export type PaletteOrder = { mode: SortMode; custom: string[]; random: string[] };

const storageKey = (id: string) => "colors-studio:palette-order" + (id === "original" ? "" : ":" + id);
export const initialOrder: PaletteOrder = { mode: "custom", custom: [], random: [] };

export function readPaletteOrder(id: string): PaletteOrder {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(id)) ?? "null");
    if (saved && Object.hasOwn(sortLabels, saved.mode) && Array.isArray(saved.custom) && Array.isArray(saved.random)) {
      return saved;
    }
  } catch {
    // Sorting remains available if browser storage is disabled.
  }
  return initialOrder;
}

export function storePaletteOrder(id: string, order: PaletteOrder) {
  try {
    localStorage.setItem(storageKey(id), JSON.stringify(order));
  } catch {
    // Keep the current order in memory.
  }
}

export function forgetPaletteOrder(id: string) {
  try {
    localStorage.removeItem(storageKey(id));
  } catch {
    // The collection itself has already been removed.
  }
}

function hue(hex: string) {
  const [red, green, blue] = toRgb(hex);
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);
  if (!delta) return null;
  const segment = max === red ? (green - blue) / delta
    : max === green ? (blue - red) / delta + 2
    : (red - green) / delta + 4;
  return (segment * 60 + 360) % 360;
}

export function orderColors(colors: string[], order: PaletteOrder) {
  if (order.mode === "custom" || order.mode === "random") {
    const available = new Set(colors);
    return [...new Set([...order[order.mode].filter(color => available.has(color)), ...colors])];
  }

  const chromatic: { hex: string; hue: number }[] = [];
  const neutrals: string[] = [];
  for (const hex of colors) {
    const angle = hue(hex);
    if (angle === null) neutrals.push(hex);
    else chromatic.push({ hex, hue: angle });
  }
  if (order.mode === "temperature") {
    const warmth = (angle: number) => Math.cos((angle - 45) * Math.PI / 180);
    return [...chromatic.sort((a, b) => warmth(a.hue) - warmth(b.hue)).map(color => color.hex), ...neutrals];
  }

  chromatic.sort((a, b) => a.hue - b.hue);
  const paired: string[] = [];
  while (chromatic.length) {
    const first = chromatic.shift()!;
    paired.push(first.hex);
    if (!chromatic.length) break;
    const distance = (angle: number) => Math.abs(Math.abs(first.hue - angle) - 180);
    const closest = chromatic.reduce((best, color, index) =>
      distance(color.hue) < distance(chromatic[best].hue) ? index : best, 0);
    paired.push(chromatic.splice(closest, 1)[0].hex);
  }
  return [...paired, ...neutrals];
}

export function shuffleColors(colors: string[]) {
  const shuffled = [...colors];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  if (shuffled.length > 1 && shuffled.every((color, index) => color === colors[index])) {
    shuffled.push(shuffled.shift()!);
  }
  return shuffled;
}

export function moveColor(colors: string[], source: string, target: string) {
  const from = colors.indexOf(source);
  const to = colors.indexOf(target);
  if (from < 0 || to < 0 || from === to) return colors;
  const reordered = [...colors];
  reordered.splice(from, 1);
  reordered.splice(to, 0, source);
  return reordered;
}
