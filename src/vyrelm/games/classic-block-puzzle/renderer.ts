import {
  BOARD_SIZE,
  canPlaceCells,
  type BoardOrigin,
  type GameState,
  type PieceInstance,
} from "./engine.ts";
import { getPieceOrientation } from "./pieces.ts";

const COLORS = {
  board: "#ffffff",
  empty: "#f5f6fa",
  grid: "#dfe1e9",
  occupied: "#8b75ff",
  occupiedEdge: "#6652d4",
  valid: "#b9eb6b",
  validEdge: "#32451d",
  invalid: "#ff8c77",
  invalidEdge: "#792d21",
  previewMark: "#11172b",
} as const;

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
): void {
  const centerX = x + size / 2;
  const centerY = y + size / 2;
  context.strokeStyle = COLORS.previewMark;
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

export function drawBoard(
  canvas: HTMLCanvasElement,
  state: GameState,
  selectedPiece: PieceInstance | null,
  previewOrigin: BoardOrigin | null,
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

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, width);
  roundedRect(context, 0, 0, width, width, Math.min(20, width * 0.045));
  context.fillStyle = COLORS.board;
  context.fill();

  const cellSize = width / BOARD_SIZE;
  const gap = Math.min(3, cellSize * 0.085);
  const blockSize = cellSize - gap * 2;
  const radius = Math.max(2, Math.min(7, blockSize * 0.22));

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      const x = column * cellSize + gap;
      const y = row * cellSize + gap;
      const occupied = state.board[row * BOARD_SIZE + column] === 1;
      drawCell(
        context,
        x,
        y,
        blockSize,
        occupied ? COLORS.occupied : COLORS.empty,
        occupied ? COLORS.occupiedEdge : COLORS.grid,
        radius,
      );
      if (occupied) {
        roundedRect(context, x + blockSize * 0.2, y + blockSize * 0.16, blockSize * 0.6, Math.max(1, blockSize * 0.09), 2);
        context.fillStyle = "#ffffff70";
        context.fill();
      }
    }
  }

  if (!selectedPiece || !previewOrigin) return null;
  const orientation = getPieceOrientation(selectedPiece.templateId, selectedPiece.rotation);
  const valid = canPlaceCells(state.board, orientation.cells, previewOrigin);

  for (const cell of orientation.cells) {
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
      valid ? COLORS.valid : COLORS.invalid,
      valid ? COLORS.validEdge : COLORS.invalidEdge,
      radius,
    );
    if (!valid) {
      context.save();
      roundedRect(context, x, y, blockSize, blockSize, radius);
      context.clip();
      context.strokeStyle = "#792d2155";
      context.lineWidth = Math.max(1, cellSize * 0.055);
      for (let offset = -blockSize; offset < blockSize * 2; offset += Math.max(6, cellSize * 0.28)) {
        context.beginPath();
        context.moveTo(x + offset, y + blockSize);
        context.lineTo(x + offset + blockSize, y);
        context.stroke();
      }
      context.restore();
    }
    drawPreviewMark(context, x, y, blockSize, valid);
  }

  return valid;
}

export function boardOriginFromPointer(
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
