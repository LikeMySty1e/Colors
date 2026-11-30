import originalColors from "@/data/colors.json";

const namedColors: Record<string, string> = {
  green: "#008000",
  red: "#FF0000",
  grey: "#808080",
  pink: "#FFC0CB",
  purple: "#800080",
};

export const referenceColors = originalColors.map(value => ({
  label: value,
  hex: namedColors[value] ?? value.toUpperCase(),
}));

export const defaultColor = "#A069E7";
export function normalizeHex(value: string) {
  const digits = value.trim().replace(/^#/, "");
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(digits)) return null;
  return "#" + (digits.length === 3 ? [...digits].map(digit => digit.repeat(2)).join("") : digits).toUpperCase();
}

export function toHex(red: number, green: number, blue: number) {
  return "#" + [red, green, blue].map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function toRgb(hex: string) {
  return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
}
