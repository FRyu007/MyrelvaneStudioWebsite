import {
  BOARD_SIZE,
  canPlaceCells,
  type BoardOrigin,
  type GameState,
  type PieceInstance,
} from "./engine.ts";
import type { GameTheme } from "./view.ts";

interface BoardColors {
  readonly board: string;
  readonly empty: string;
  readonly grid: string;
  readonly occupied: readonly [string, string, string, string, string];
  readonly occupiedEdges: readonly [string, string, string, string, string];
  readonly valid: string;
  readonly validEdge: string;
  readonly invalid: string;
  readonly invalidEdge: string;
  readonly previewMark: string;
  readonly eraseHighlight: string;
}

const COLORS: Readonly<Record<GameTheme, BoardColors>> = {
  light: {
    board: "#ffffff",
    empty: "#f5f6fa",
    grid: "#dfe1e9",
    occupied: ["#ef6262", "#55c7df", "#b9eb6b", "#8b75ff", "#f4a340"],
    occupiedEdges: ["#a63e3e", "#1a7789", "#506d26", "#6652d4", "#985900"],
    valid: "#b9eb6b",
    validEdge: "#32451d",
    invalid: "#ff8c77",
    invalidEdge: "#792d21",
    previewMark: "#11172b",
    eraseHighlight: "#11172b",
  },
  dark: {
    board: "#191f2d",
    empty: "#242b3b",
    grid: "#394257",
    occupied: ["#ff8585", "#66d4e5", "#c7ef84", "#a996ff", "#ffc15e"],
    occupiedEdges: ["#a94f4f", "#317d8a", "#617d38", "#7462cb", "#9d671d"],
    valid: "#c7ef84",
    validEdge: "#29381a",
    invalid: "#ff9785",
    invalidEdge: "#783b30",
    previewMark: "#10131d",
    eraseHighlight: "#f4f5fa",
  },
};

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function drawCell(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  fill: string,
  edge: string,
  radius: number,
): void {
  roundedRect(context, x, y, size, size, radius);
  context.fillStyle = fill;
  context.fill();
  context.strokeStyle = edge;
  context.lineWidth = Math.max(1, size * 0.045);
  context.stroke();
}

function drawPreviewMark(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  valid: boolean,
  color: string,
): void {
  const centerX = x + size / 2;
  const centerY = y + size / 2;
  context.strokeStyle = color;
  context.lineWidth = Math.max(1.5, size * 0.075);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  if (valid) {
    context.moveTo(centerX - size * 0.18, centerY);
    context.lineTo(centerX - size * 0.04, centerY + size * 0.14);
    context.lineTo(centerX + size * 0.2, centerY - size * 0.17);
  } else {
    context.moveTo(centerX - size * 0.13, centerY - size * 0.13);
    context.lineTo(centerX + size * 0.13, centerY + size * 0.13);
    context.moveTo(centerX + size * 0.13, centerY - size * 0.13);
    context.lineTo(centerX - size * 0.13, centerY + size * 0.13);
  }
  context.stroke();
}

function drawEraseOutline(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  context.save();
  context.strokeStyle = color;
  context.lineWidth = Math.max(2, size * 0.08);
  context.setLineDash([Math.max(3, size * 0.16), Math.max(2, size * 0.08)]);
  roundedRect(context, x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8, size * 0.18);
  context.stroke();
  context.restore();
}

export function drawBoard(
  canvas: HTMLCanvasElement,
  state: GameState,
  selectedPiece: PieceInstance | null,
  previewOrigin: BoardOrigin | null,
  theme: GameTheme,
  highlightedPlacementId: number | null,
): boolean | null {
  const width = canvas.getBoundingClientRect().width;
  if (width <= 0) return null;

  const pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 2);
  const backingSize = Math.round(width * pixelRatio);
  if (canvas.width !== backingSize || canvas.height !== backingSize) {
    canvas.width = backingSize;
    canvas.height = backingSize;
  }
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable.");

  const colors = COLORS[theme];
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, width);
  roundedRect(context, 0, 0, width, width, Math.min(20, width * 0.045));
  context.fillStyle = colors.board;
  context.fill();

  const cellSize = width / BOARD_SIZE;
  const gap = Math.min(3, cellSize * 0.085);
  const blockSize = cellSize - gap * 2;
  const radius = Math.max(2, Math.min(7, blockSize * 0.22));

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      const x = column * cellSize + gap;
      const y = row * cellSize + gap;
      const index = row * BOARD_SIZE + column;
      const owner = state.board[index] ?? 0;
      const paletteIndex = Math.max(0, Math.min(colors.occupied.length - 1, (state.boardColors[index] ?? 0) - 1));
      drawCell(
        context,
        x,
        y,
        blockSize,
        owner === 0 ? colors.empty : colors.occupied[paletteIndex]!,
        owner === 0 ? colors.grid : colors.occupiedEdges[paletteIndex]!,
        radius,
      );
      if (owner !== 0) {
        const color = state.boardColors[index] ?? 0;
        const markers = ["", "●", "◆", "▲", "■", "✚"];
        const marker = markers[color] ?? "●";
        context.fillStyle = theme === "dark" ? "#10131d" : "#ffffff";
        context.globalAlpha = 0.75;
        context.font = `700 ${Math.max(7, blockSize * 0.42)}px system-ui, sans-serif`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(marker, x + blockSize / 2, y + blockSize / 2 + blockSize * 0.02);
        context.globalAlpha = 1;
      }
      if (highlightedPlacementId !== null && owner === highlightedPlacementId) {
        drawEraseOutline(context, x, y, blockSize, colors.eraseHighlight);
      }
    }
  }

  if (!selectedPiece || !previewOrigin) return null;
  const valid = canPlaceCells(state.board, selectedPiece.cells, previewOrigin);

  for (const cell of selectedPiece.cells) {
    const column = previewOrigin.x + cell.x;
    const row = previewOrigin.y + cell.y;
    if (column < 0 || column >= BOARD_SIZE || row < 0 || row >= BOARD_SIZE) continue;
    const x = column * cellSize + gap;
    const y = row * cellSize + gap;
    drawCell(
      context,
      x,
      y,
      blockSize,
      valid ? colors.valid : colors.invalid,
      valid ? colors.validEdge : colors.invalidEdge,
      radius,
    );
    if (!valid) {
      context.save();
      roundedRect(context, x, y, blockSize, blockSize, radius);
      context.clip();
      context.strokeStyle = theme === "dark" ? "#10131d80" : "#792d2155";
      context.lineWidth = Math.max(1, cellSize * 0.055);
      for (let offset = -blockSize; offset < blockSize * 2; offset += Math.max(6, cellSize * 0.28)) {
        context.beginPath();
        context.moveTo(x + offset, y + blockSize);
        context.lineTo(x + offset + blockSize, y);
        context.stroke();
      }
      context.restore();
    }
    drawPreviewMark(context, x, y, blockSize, valid, colors.previewMark);
  }
  return valid;
}

export function boardCellFromPointer(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): BoardOrigin | null {
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0 ||
      clientX < bounds.left || clientX >= bounds.right ||
      clientY < bounds.top || clientY >= bounds.bottom) return null;

  return {
    x: Math.floor((clientX - bounds.left) * BOARD_SIZE / bounds.width),
    y: Math.floor((clientY - bounds.top) * BOARD_SIZE / bounds.height),
  };
}

export function boardOriginFromPointer(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): BoardOrigin | null {
  return boardCellFromPointer(canvas, clientX, clientY);
}
