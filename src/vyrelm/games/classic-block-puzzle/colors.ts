export const PIECE_COLORS = [
  { id: "red", name: "Red", hex: "#EF6262", darkHex: "#FF8585", pattern: "●" },
  { id: "blue", name: "Blue", hex: "#55C7DF", darkHex: "#66D4E5", pattern: "◆" },
  { id: "green", name: "Green", hex: "#B9EB6B", darkHex: "#C7EF84", pattern: "▲" },
  { id: "purple", name: "Purple", hex: "#8B75FF", darkHex: "#A996FF", pattern: "■" },
  { id: "orange", name: "Orange", hex: "#F4A340", darkHex: "#FFC15E", pattern: "✚" },
] as const;

export type PieceColor = (typeof PIECE_COLORS)[number]["id"];

const colorById = new Map<string, (typeof PIECE_COLORS)[number]>(
  PIECE_COLORS.map((color) => [color.id, color]),
);

export function getPieceColor(color: PieceColor): (typeof PIECE_COLORS)[number] {
  const found = colorById.get(color);
  if (!found) throw new RangeError(`Unknown piece color "${color}".`);
  return found;
}

export function isPieceColor(value: unknown): value is PieceColor {
  return typeof value === "string" && colorById.has(value);
}
