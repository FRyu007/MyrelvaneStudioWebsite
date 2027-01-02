export interface CellOffset {
  readonly x: number;
  readonly y: number;
}

export type PieceSizeBand = "Small" | "Medium" | "Large";

export interface PieceTemplate {
  readonly id: string;
  readonly name: string;
  readonly band: PieceSizeBand;
  readonly cells: readonly CellOffset[];
}

export const PIECE_TEMPLATES = [
  { id: "dot", name: "Dot", band: "Small", cells: [{ x: 0, y: 0 }] },
  { id: "domino", name: "Domino", band: "Small", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }] },
  { id: "tri-line", name: "Tri-line", band: "Small", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }] },
  { id: "tri-corner", name: "Tri-corner", band: "Small", cells: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }] },
  { id: "i", name: "I", band: "Medium", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }] },
  { id: "o", name: "O", band: "Medium", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }] },
  { id: "t", name: "T", band: "Medium", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 }] },
  { id: "j", name: "J", band: "Medium", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 2 }] },
  { id: "l", name: "L", band: "Medium", cells: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }, { x: 1, y: 2 }] },
  { id: "s", name: "S", band: "Medium", cells: [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }] },
  { id: "z", name: "Z", band: "Medium", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 1 }] },
  { id: "x", name: "X", band: "Large", cells: [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }] },
  { id: "p", name: "P", band: "Large", cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 0, y: 2 }] },
  { id: "u", name: "U", band: "Large", cells: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }] },
] as const satisfies readonly PieceTemplate[];

export type PieceTemplateId = (typeof PIECE_TEMPLATES)[number]["id"];

export interface PieceOrientation {
  readonly rotation: number;
  readonly cells: readonly CellOffset[];
  readonly width: number;
  readonly height: number;
}

const templatesById = new Map<string, (typeof PIECE_TEMPLATES)[number]>(
  PIECE_TEMPLATES.map((template) => [template.id, template]),
);

export function getPieceTemplate(id: PieceTemplateId): (typeof PIECE_TEMPLATES)[number] {
  const template = templatesById.get(id);
  if (!template) throw new RangeError(`Unknown piece template "${id}".`);
  return template;
}

function normalizeCells(cells: readonly CellOffset[]): readonly CellOffset[] {
  if (cells.length === 0) return [];
  const minX = Math.min(...cells.map((cell) => cell.x));
  const minY = Math.min(...cells.map((cell) => cell.y));
  return cells
    .map(({ x, y }) => ({ x: x - minX, y: y - minY }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

export function normalizePieceCells(cells: readonly CellOffset[]): readonly CellOffset[] {
  return normalizeCells(cells);
}

export function rotateCellsClockwise(cells: readonly CellOffset[]): readonly CellOffset[] {
  if (cells.length === 0) return [];
  const height = Math.max(...cells.map((cell) => cell.y)) + 1;
  return normalizeCells(cells.map(({ x, y }) => ({ x: height - 1 - y, y: x })));
}

export function mirrorCellsHorizontally(cells: readonly CellOffset[]): readonly CellOffset[] {
  if (cells.length === 0) return [];
  const width = Math.max(...cells.map((cell) => cell.x)) + 1;
  return normalizeCells(cells.map(({ x, y }) => ({ x: width - 1 - x, y })));
}

export function pieceGeometryKey(cells: readonly CellOffset[]): string {
  return normalizeCells(cells).map(({ x, y }) => `${x},${y}`).join(";");
}

export function getPieceBounds(cells: readonly CellOffset[]): { readonly width: number; readonly height: number } {
  if (cells.length === 0) return { width: 0, height: 0 };
  return {
    width: Math.max(...cells.map((cell) => cell.x)) + 1,
    height: Math.max(...cells.map((cell) => cell.y)) + 1,
  };
}

function orientationFor(rotation: number, cells: readonly CellOffset[]): PieceOrientation {
  const width = Math.max(...cells.map((cell) => cell.x)) + 1;
  const height = Math.max(...cells.map((cell) => cell.y)) + 1;
  return { rotation, cells, width, height };
}

export function getPieceOrientation(id: PieceTemplateId, rotation: number): PieceOrientation {
  if (!Number.isInteger(rotation)) throw new TypeError("Piece rotation must be an integer.");
  let cells: readonly CellOffset[] = getPieceTemplate(id).cells;
  const normalizedRotation = ((rotation % 4) + 4) % 4;
  for (let turn = 0; turn < normalizedRotation; turn += 1) {
    cells = rotateCellsClockwise(cells);
  }
  return orientationFor(normalizedRotation, cells);
}

export function getUniquePieceOrientations(id: PieceTemplateId): readonly PieceOrientation[] {
  const orientations: PieceOrientation[] = [];
  const seen = new Set<string>();

  for (let rotation = 0; rotation < 4; rotation += 1) {
    const orientation = getPieceOrientation(id, rotation);
    const key = orientation.cells.map(({ x, y }) => `${x},${y}`).join(";");
    if (seen.has(key)) continue;
    seen.add(key);
    orientations.push(orientation);
  }

  return orientations;
}
