import {
  getPieceOrientation,
  getPieceTemplate,
  getUniquePieceOrientations,
  PIECE_TEMPLATES,
  type CellOffset,
  type PieceTemplateId,
} from "./pieces.ts";
import { GENERATOR_VERSION, shufflePieceBag } from "./random.ts";

export const BOARD_SIZE = 10;
export const BOARD_CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
export const BEST_SCORE_KEY = "best-score";
export const BEST_SCORE_VERSION = 1;

export type GameStatus = "ready" | "playing" | "paused" | "completed";

export interface BoardOrigin {
  readonly x: number;
  readonly y: number;
}

export interface PieceInstance {
  readonly instanceId: number;
  readonly templateId: PieceTemplateId;
  readonly rotation: number;
  readonly consumed: boolean;
}

export interface CompletedLines {
  readonly rows: readonly number[];
  readonly columns: readonly number[];
}

export interface GameState {
  readonly board: Uint8Array;
  readonly tray: readonly PieceInstance[];
  readonly score: number;
  readonly bestScore: number;
  readonly seed: number;
  readonly generatorVersion: typeof GENERATOR_VERSION;
  readonly randomState: number;
  readonly bag: readonly PieceTemplateId[];
  readonly bagIndex: number;
  readonly nextInstanceId: number;
  readonly status: GameStatus;
  readonly hasProgress: boolean;
}

export type PlacementFailure =
  | "game-not-playing"
  | "piece-unavailable"
  | "invalid-origin"
  | "out-of-bounds"
  | "occupied";

export type PlacementResult =
  | { readonly accepted: false; readonly reason: PlacementFailure; readonly state: GameState }
  | {
      readonly accepted: true;
      readonly state: GameState;
      readonly lines: CompletedLines;
      readonly clearedCellCount: number;
      readonly placementScore: number;
      readonly becameBest: boolean;
      readonly trayRefilled: boolean;
    };

export function createEmptyBoard(): Uint8Array {
  return new Uint8Array(BOARD_CELL_COUNT);
}

export function isBoard(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array &&
    value.length === BOARD_CELL_COUNT &&
    value.every((cell) => cell === 0 || cell === 1);
}

export function isBestScore(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function canPlaceCells(
  board: Uint8Array,
  cells: readonly CellOffset[],
  origin: BoardOrigin,
): boolean {
  if (
    !isBoard(board) ||
    !Number.isInteger(origin.x) ||
    !Number.isInteger(origin.y) ||
    cells.length === 0
  ) return false;

  for (const cell of cells) {
    const x = origin.x + cell.x;
    const y = origin.y + cell.y;
    if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) return false;
    if (board[y * BOARD_SIZE + x] !== 0) return false;
  }
  return true;
}

export function canPlacePiece(
  board: Uint8Array,
  templateId: PieceTemplateId,
  rotation: number,
  origin: BoardOrigin,
): boolean {
  if (!Number.isInteger(rotation)) return false;
  return canPlaceCells(board, getPieceOrientation(templateId, rotation).cells, origin);
}

export function findCompletedLines(board: Uint8Array): CompletedLines {
  if (!isBoard(board)) throw new TypeError("Board must contain exactly 100 binary cells.");
  const rows: number[] = [];
  const columns: number[] = [];

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    let full = true;
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      if (board[row * BOARD_SIZE + column] === 0) {
        full = false;
        break;
      }
    }
    if (full) rows.push(row);
  }

  for (let column = 0; column < BOARD_SIZE; column += 1) {
    let full = true;
    for (let row = 0; row < BOARD_SIZE; row += 1) {
      if (board[row * BOARD_SIZE + column] === 0) {
        full = false;
        break;
      }
    }
    if (full) columns.push(column);
  }

  return { rows, columns };
}

export function clearCompletedLines(
  board: Uint8Array,
  lines: CompletedLines,
): { readonly board: Uint8Array; readonly clearedCellCount: number } {
  if (!isBoard(board)) throw new TypeError("Board must contain exactly 100 binary cells.");
  const rows = new Set(lines.rows);
  const columns = new Set(lines.columns);
  const nextBoard = new Uint8Array(board);
  let clearedCellCount = 0;

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      if (!rows.has(row) && !columns.has(column)) continue;
      const index = row * BOARD_SIZE + column;
      if (nextBoard[index] === 1) {
        nextBoard[index] = 0;
        clearedCellCount += 1;
      }
    }
  }

  return { board: nextBoard, clearedCellCount };
}

export function calculatePlacementScore(placedCellCount: number, lineCount: number): number {
  if (!Number.isInteger(placedCellCount) || placedCellCount < 1 ||
      !Number.isInteger(lineCount) || lineCount < 0) {
    throw new RangeError("Placement cells and cleared lines must be non-negative integers.");
  }
  const score = placedCellCount + 10 * lineCount + 5 * lineCount * (lineCount - 1);
  return Math.min(score, Number.MAX_SAFE_INTEGER);
}

export function hasAnyLegalPlacement(board: Uint8Array, pieces: readonly PieceInstance[]): boolean {
  if (!isBoard(board)) throw new TypeError("Board must contain exactly 100 binary cells.");

  for (const piece of pieces) {
    if (piece.consumed) continue;
    for (const orientation of getUniquePieceOrientations(piece.templateId)) {
      for (let y = 0; y <= BOARD_SIZE - orientation.height; y += 1) {
        for (let x = 0; x <= BOARD_SIZE - orientation.width; x += 1) {
          if (canPlaceCells(board, orientation.cells, { x, y })) return true;
        }
      }
    }
  }
  return false;
}

export function isGameOver(board: Uint8Array, pieces: readonly PieceInstance[]): boolean {
  return !hasAnyLegalPlacement(board, pieces);
}

interface DrawResult {
  readonly tray: readonly PieceInstance[];
  readonly bag: readonly PieceTemplateId[];
  readonly bagIndex: number;
  readonly randomState: number;
  readonly nextInstanceId: number;
}

function drawPieces(state: Pick<GameState, "bag" | "bagIndex" | "randomState" | "nextInstanceId">): DrawResult {
  let bag = state.bag;
  let bagIndex = state.bagIndex;
  let randomState = state.randomState;
  let nextInstanceId = state.nextInstanceId;
  const tray: PieceInstance[] = [];

  for (let slot = 0; slot < 3; slot += 1) {
    if (bagIndex >= bag.length) {
      const shuffled = shufflePieceBag(randomState);
      bag = shuffled.bag;
      randomState = shuffled.state;
      bagIndex = 0;
    }

    const templateId = bag[bagIndex];
    if (!templateId) throw new Error("Piece bag did not contain a template at its draw index.");
    tray.push({ instanceId: nextInstanceId, templateId, rotation: 0, consumed: false });
    nextInstanceId += 1;
    bagIndex += 1;
  }

  return { tray, bag, bagIndex, randomState, nextInstanceId };
}

export function createGameState(seed: number, bestScore = 0): GameState {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError("Run seed must be an unsigned 32-bit integer.");
  }
  if (!isBestScore(bestScore)) throw new RangeError("Best score must be a non-negative safe integer.");

  const shuffled = shufflePieceBag(seed >>> 0);
  const initial: Pick<GameState, "bag" | "bagIndex" | "randomState" | "nextInstanceId"> = {
    bag: shuffled.bag,
    bagIndex: 0,
    randomState: shuffled.state,
    nextInstanceId: 0,
  };
  const dealt = drawPieces(initial);
  const state: GameState = {
    board: createEmptyBoard(),
    tray: dealt.tray,
    score: 0,
    bestScore,
    seed: seed >>> 0,
    generatorVersion: GENERATOR_VERSION,
    randomState: dealt.randomState,
    bag: dealt.bag,
    bagIndex: dealt.bagIndex,
    nextInstanceId: dealt.nextInstanceId,
    status: "ready",
    hasProgress: false,
  };

  return isGameOver(state.board, state.tray)
    ? { ...state, status: "completed" }
    : state;
}

export function startGame(state: GameState): GameState {
  return state.status === "ready" ? { ...state, status: "playing" } : state;
}

export function pauseGame(state: GameState): GameState {
  return state.status === "playing" ? { ...state, status: "paused" } : state;
}

export function resumeGame(state: GameState): GameState {
  return state.status === "paused" ? { ...state, status: "playing" } : state;
}

export function rotatePiece(state: GameState, instanceId: number): GameState {
  if (state.status !== "playing") return state;
  let found = false;
  const tray = state.tray.map((piece) => {
    if (piece.instanceId !== instanceId || piece.consumed) return piece;
    found = true;
    return { ...piece, rotation: (piece.rotation + 1) % 4 };
  });
  return found ? { ...state, tray } : state;
}

export function placePiece(
  state: GameState,
  instanceId: number,
  origin: BoardOrigin,
): PlacementResult {
  if (state.status !== "playing") return { accepted: false, reason: "game-not-playing", state };
  const piece = state.tray.find((candidate) => candidate.instanceId === instanceId && !candidate.consumed);
  if (!piece) return { accepted: false, reason: "piece-unavailable", state };
  if (!Number.isInteger(origin.x) || !Number.isInteger(origin.y)) {
    return { accepted: false, reason: "invalid-origin", state };
  }

  const cells = getPieceOrientation(piece.templateId, piece.rotation).cells;
  if (cells.some(({ x, y }) => origin.x + x < 0 || origin.x + x >= BOARD_SIZE ||
    origin.y + y < 0 || origin.y + y >= BOARD_SIZE)) {
    return { accepted: false, reason: "out-of-bounds", state };
  }
  if (!canPlaceCells(state.board, cells, origin)) {
    return { accepted: false, reason: "occupied", state };
  }

  const placedBoard = new Uint8Array(state.board);
  for (const cell of cells) placedBoard[(origin.y + cell.y) * BOARD_SIZE + origin.x + cell.x] = 1;
  const lines = findCompletedLines(placedBoard);
  const cleared = clearCompletedLines(placedBoard, lines);
  const lineCount = lines.rows.length + lines.columns.length;
  const placementScore = calculatePlacementScore(cells.length, lineCount);
  const score = Math.min(state.score + placementScore, Number.MAX_SAFE_INTEGER);
  const bestScore = Math.max(state.bestScore, score);
  const consumedTray = state.tray.map((candidate) =>
    candidate.instanceId === piece.instanceId ? { ...candidate, consumed: true } : candidate,
  );
  const trayRefilled = consumedTray.every((candidate) => candidate.consumed);
  const nextDeal = trayRefilled
    ? drawPieces(state)
    : {
        tray: consumedTray,
        bag: state.bag,
        bagIndex: state.bagIndex,
        randomState: state.randomState,
        nextInstanceId: state.nextInstanceId,
      };

  const nextState: GameState = {
    ...state,
    board: cleared.board,
    tray: nextDeal.tray,
    bag: nextDeal.bag,
    bagIndex: nextDeal.bagIndex,
    randomState: nextDeal.randomState,
    nextInstanceId: nextDeal.nextInstanceId,
    score,
    bestScore,
    status: isGameOver(cleared.board, nextDeal.tray) ? "completed" : "playing",
    hasProgress: true,
  };

  return {
    accepted: true,
    state: nextState,
    lines,
    clearedCellCount: cleared.clearedCellCount,
    placementScore,
    becameBest: bestScore > state.bestScore,
    trayRefilled,
  };
}

export function pieceCellCount(templateId: PieceTemplateId): number {
  return getPieceTemplate(templateId).cells.length;
}

export function getPieceIds(): readonly PieceTemplateId[] {
  return PIECE_TEMPLATES.map((template) => template.id);
}
