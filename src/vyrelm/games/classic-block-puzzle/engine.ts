import {
  getPieceBounds,
  getPieceTemplate,
  mirrorCellsHorizontally,
  normalizePieceCells,
  pieceGeometryKey,
  rotateCellsClockwise,
  PIECE_TEMPLATES,
  type CellOffset,
  type PieceTemplateId,
} from "./pieces.ts";
import { PIECE_COLORS, type PieceColor } from "./colors.ts";
import {
  COLOR_GENERATOR_VERSION,
  createRewardSeed,
  createColorSeed,
  createObjectiveSeed,
  GENERATOR_VERSION,
  nextRandomInteger,
  OBJECTIVE_GENERATOR_VERSION,
  REWARD_GENERATOR_VERSION,
  shuffleColorBag,
  shufflePieceBag,
} from "./random.ts";

export const BOARD_SIZE = 8;
export const BOARD_CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
export const BEST_SCORE_KEY = "best-score";
export const BEST_SCORE_VERSION = 1;
export const THEME_KEY = "theme";
export const THEME_VERSION = 1;

export type AbilityType = "rotate" | "reverse" | "erase";
export type GameStatus = "ready" | "playing" | "recovery" | "level-complete" | "paused" | "completed";
export type ActiveGameStatus = Exclude<GameStatus, "paused" | "completed">;

export interface BoardOrigin {
  readonly x: number;
  readonly y: number;
}

export interface PieceInstance {
  readonly instanceId: number;
  readonly templateId: PieceTemplateId;
  readonly color: PieceColor;
  readonly cells: readonly CellOffset[];
  readonly consumed: boolean;
}

export interface PlacedPieceRecord {
  readonly placementId: number;
  readonly trayInstanceId: number;
  readonly templateId: PieceTemplateId;
}

export interface AbilityInventory {
  readonly rotate: number;
  readonly reverse: number;
  readonly erase: number;
}

export interface LevelReward {
  readonly completedLevel: number;
  readonly standard: readonly AbilityType[];
  readonly random: readonly AbilityType[];
}

export interface ColorObjective {
  readonly color: PieceColor;
  readonly target: number;
  readonly cleared: number;
}

export interface ObjectiveDifficulty {
  readonly countMin: number;
  readonly countMax: number;
  readonly targetMin: number;
  readonly targetMax: number;
  readonly totalTarget: number;
}

export interface CompletedLines {
  readonly rows: readonly number[];
  readonly columns: readonly number[];
}

export interface GameState {
  readonly board: Uint32Array;
  readonly boardColors: Uint8Array;
  readonly tray: readonly PieceInstance[];
  readonly placedPieces: readonly PlacedPieceRecord[];
  readonly score: number;
  readonly bestScore: number;
  readonly seed: number;
  readonly generatorVersion: typeof GENERATOR_VERSION;
  readonly randomState: number;
  readonly bag: readonly PieceTemplateId[];
  readonly bagIndex: number;
  readonly colorRandomState: number;
  readonly colorBag: readonly PieceColor[];
  readonly colorBagIndex: number;
  readonly colorGeneratorVersion: typeof COLOR_GENERATOR_VERSION;
  readonly objectiveRandomState: number;
  readonly objectiveGeneratorVersion: typeof OBJECTIVE_GENERATOR_VERSION;
  readonly objectives: readonly ColorObjective[];
  readonly nextInstanceId: number;
  readonly nextPlacementId: number;
  readonly rewardRandomState: number;
  readonly rewardGeneratorVersion: typeof REWARD_GENERATOR_VERSION;
  readonly abilityCharges: AbilityInventory;
  readonly level: number;
  readonly levelReward: LevelReward | null;
  readonly status: GameStatus;
  readonly pausedFrom: ActiveGameStatus | null;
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
      readonly trayCompleted: boolean;
      readonly clearedColors: Readonly<Partial<Record<PieceColor, number>>>;
      readonly objectives: readonly ColorObjective[];
      readonly completedObjectiveColors: readonly PieceColor[];
      readonly levelCompleted: boolean;
      readonly gameOver: boolean;
    };

export type AbilityFailure =
  | "game-not-active"
  | "piece-unavailable"
  | "no-charges"
  | "no-change"
  | "piece-not-found";

export type AbilityResult =
  | { readonly accepted: false; readonly reason: AbilityFailure; readonly state: GameState }
  | {
      readonly accepted: true;
      readonly state: GameState;
      readonly changedCellCount?: number;
      readonly ability: AbilityType;
      readonly gameOver: boolean;
    };

export interface EraseCandidate {
  readonly placementId: number;
  readonly trayInstanceId: number;
  readonly templateId: PieceTemplateId;
  readonly survivingCellCount: number;
}

const COLOR_INDEX: Readonly<Record<PieceColor, number>> = {
  red: 1,
  blue: 2,
  green: 3,
  purple: 4,
  orange: 5,
};

const COLOR_FROM_INDEX: readonly (PieceColor | null)[] = [null, "red", "blue", "green", "purple", "orange"];

function colorIndex(color: PieceColor): number {
  return COLOR_INDEX[color];
}

export function getObjectiveDifficulty(level: number): ObjectiveDifficulty {
  if (!Number.isSafeInteger(level) || level < 1) {
    throw new RangeError("Level must be a positive safe integer.");
  }
  const totalTarget = level * 3 + 12;
  if (!Number.isSafeInteger(totalTarget)) {
    throw new RangeError("Level objective total exceeds the supported safe integer range.");
  }
  const targetMin = Math.max(1, Math.floor(totalTarget / 10));
  return {
    countMin: 3,
    countMax: 5,
    targetMin,
    targetMax: Math.ceil(totalTarget * 0.7),
    totalTarget,
  };
}

export function generateLevelObjectives(
  level: number,
  initialRandomState: number,
): { readonly objectives: readonly ColorObjective[]; readonly randomState: number } {
  const difficulty = getObjectiveDifficulty(level);
  let randomState = initialRandomState >>> 0;
  const countRoll = nextRandomInteger(randomState, difficulty.countMax - difficulty.countMin);
  randomState = countRoll.state;
  const count = difficulty.countMin + countRoll.value;
  const colorBag = [...PIECE_COLORS.map((color) => color.id)];
  for (let index = colorBag.length - 1; index > 0; index -= 1) {
    const choice = nextRandomInteger(randomState, index);
    randomState = choice.state;
    [colorBag[index], colorBag[choice.value]] = [colorBag[choice.value]!, colorBag[index]!];
  }

  const selectedColors: PieceColor[] = [];
  for (let index = 0; index < count; index += 1) {
    const color = colorBag[index];
    if (!color) throw new Error("Objective color selection returned an invalid color.");
    selectedColors.push(color);
  }

  const weights: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const weightRoll = nextRandomInteger(randomState, 100);
    randomState = weightRoll.state;
    weights.push(50 + weightRoll.value);
  }

  const distributable = difficulty.totalTarget - count * difficulty.targetMin;
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = weights.map((weight) => distributable * weight / weightTotal);
  const allocations = shares.map(Math.floor);
  let remainder = distributable - allocations.reduce((sum, allocation) => sum + allocation, 0);
  const shareOrder = shares
    .map((share, index) => ({ index, fraction: share - Math.floor(share) }))
    .sort((left, right) => right.fraction - left.fraction);
  for (let index = 0; remainder > 0; index += 1) {
    const share = shareOrder[index % shareOrder.length];
    if (!share) break;
    allocations[share.index] = (allocations[share.index] ?? 0) + 1;
    remainder -= 1;
  }
  const objectives = selectedColors.map((color, index) => ({
    color,
    target: difficulty.targetMin + (allocations[index] ?? 0),
    cleared: 0,
  }));
  return { objectives, randomState };
}

export function createEmptyBoard(): Uint32Array {
  return new Uint32Array(BOARD_CELL_COUNT);
}

export function createEmptyBoardColors(): Uint8Array {
  return new Uint8Array(BOARD_CELL_COUNT);
}

export function isBoard(value: unknown): value is Uint32Array {
  return value instanceof Uint32Array && value.length === BOARD_CELL_COUNT;
}

export function isBoardColors(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array &&
    value.length === BOARD_CELL_COUNT &&
    value.every((color) => color <= PIECE_COLORS.length);
}

export function isBestScore(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isThemePreference(value: unknown): value is "light" | "dark" {
  return value === "light" || value === "dark";
}

export function isAbilityInventory(value: unknown): value is AbilityInventory {
  if (typeof value !== "object" || value === null) return false;
  const inventory = value as Record<string, unknown>;
  return (["rotate", "reverse", "erase"] as const).every((ability) =>
    typeof inventory[ability] === "number" &&
    Number.isSafeInteger(inventory[ability]) &&
    (inventory[ability] as number) >= 0,
  );
}

export function canPlaceCells(
  board: Uint32Array,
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
  board: Uint32Array,
  templateId: PieceTemplateId,
  rotation: number,
  origin: BoardOrigin,
): boolean {
  if (!Number.isInteger(rotation)) return false;
  let cells: readonly CellOffset[] = getPieceTemplate(templateId).cells;
  const turns = ((rotation % 4) + 4) % 4;
  for (let turn = 0; turn < turns; turn += 1) cells = rotateCellsClockwise(cells);
  return canPlaceCells(board, cells, origin);
}

export function findCompletedLines(board: Uint32Array): CompletedLines {
  if (!isBoard(board)) throw new TypeError("Board must contain exactly 64 cells.");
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
  board: Uint32Array,
  lines: CompletedLines,
): { readonly board: Uint32Array; readonly clearedCellCount: number } {
  if (!isBoard(board)) throw new TypeError("Board must contain exactly 64 cells.");
  const rows = new Set(lines.rows);
  const columns = new Set(lines.columns);
  const nextBoard = new Uint32Array(board);
  let clearedCellCount = 0;

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      if (!rows.has(row) && !columns.has(column)) continue;
      const index = row * BOARD_SIZE + column;
      if (nextBoard[index] !== 0) {
        nextBoard[index] = 0;
        clearedCellCount += 1;
      }
    }
  }

  return { board: nextBoard, clearedCellCount };
}

function getClearedCellIndexes(lines: CompletedLines): readonly number[] {
  const rows = new Set(lines.rows);
  const columns = new Set(lines.columns);
  const indexes: number[] = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      if (rows.has(row) || columns.has(column)) indexes.push(row * BOARD_SIZE + column);
    }
  }
  return indexes;
}

function countClearedColors(
  boardColors: Uint8Array,
  indexes: readonly number[],
): Readonly<Partial<Record<PieceColor, number>>> {
  const counts: Partial<Record<PieceColor, number>> = {};
  for (const index of indexes) {
    const color = COLOR_FROM_INDEX[boardColors[index] ?? 0];
    if (color) counts[color] = (counts[color] ?? 0) + 1;
  }
  return counts;
}

function updateObjectiveProgress(
  objectives: readonly ColorObjective[],
  clearedColors: Readonly<Partial<Record<PieceColor, number>>>,
): readonly ColorObjective[] {
  return objectives.map((objective) => ({
    ...objective,
    cleared: Math.min(objective.target, objective.cleared + (clearedColors[objective.color] ?? 0)),
  }));
}

export function calculatePlacementScore(placedCellCount: number, lineCount: number): number {
  if (!Number.isInteger(placedCellCount) || placedCellCount < 1 ||
      !Number.isInteger(lineCount) || lineCount < 0 || lineCount > BOARD_SIZE * 2) {
    throw new RangeError("Placement cells and cleared lines must be valid board counts.");
  }
  const score = placedCellCount + 10 * lineCount + 5 * lineCount * (lineCount - 1);
  return Math.min(score, Number.MAX_SAFE_INTEGER);
}

export function hasAnyLegalPlacement(
  board: Uint32Array,
  pieces: readonly PieceInstance[],
): boolean {
  if (!isBoard(board)) throw new TypeError("Board must contain exactly 64 cells.");

  for (const piece of pieces) {
    if (piece.consumed) continue;
    const { width, height } = getPieceBounds(piece.cells);
    for (let y = 0; y <= BOARD_SIZE - height; y += 1) {
      for (let x = 0; x <= BOARD_SIZE - width; x += 1) {
        if (canPlaceCells(board, piece.cells, { x, y })) return true;
      }
    }
  }
  return false;
}

export function getEraseCandidates(state: Pick<GameState, "board" | "placedPieces">): EraseCandidate[] {
  const cellCounts = new Map<number, number>();
  state.board.forEach((placementId) => {
    if (placementId !== 0) cellCounts.set(placementId, (cellCounts.get(placementId) ?? 0) + 1);
  });
  return state.placedPieces.flatMap((piece) => {
    const survivingCellCount = cellCounts.get(piece.placementId) ?? 0;
    return survivingCellCount > 0 ? [{ ...piece, survivingCellCount }] : [];
  });
}

function canTransformAny(
  pieces: readonly PieceInstance[],
  operation: (cells: readonly CellOffset[]) => readonly CellOffset[],
): boolean {
  return pieces.some((piece) =>
    !piece.consumed && pieceGeometryKey(operation(piece.cells)) !== pieceGeometryKey(piece.cells),
  );
}

export function hasUsableRecoveryAbility(
  state: Pick<GameState, "board" | "tray" | "placedPieces" | "abilityCharges">,
): boolean {
  return (
    (state.abilityCharges.rotate > 0 && canTransformAny(state.tray, rotateCellsClockwise)) ||
    (state.abilityCharges.reverse > 0 && canTransformAny(state.tray, mirrorCellsHorizontally)) ||
    (state.abilityCharges.erase > 0 && getEraseCandidates(state).length > 0)
  );
}

export function isGameOver(
  state: Pick<GameState, "board" | "tray" | "placedPieces" | "abilityCharges">,
): boolean {
  return !hasAnyLegalPlacement(state.board, state.tray) && !hasUsableRecoveryAbility(state);
}

function evaluateActiveStatus(state: GameState): GameStatus {
  if (hasAnyLegalPlacement(state.board, state.tray)) return "playing";
  return hasUsableRecoveryAbility(state) ? "recovery" : "completed";
}

function drawPieces(
  state: Pick<GameState,
    "bag" | "bagIndex" | "randomState" | "nextInstanceId" |
    "colorBag" | "colorBagIndex" | "colorRandomState"
  >,
): Pick<GameState,
  "tray" | "bag" | "bagIndex" | "randomState" | "nextInstanceId" |
  "colorBag" | "colorBagIndex" | "colorRandomState"
> {
  let bag = state.bag;
  let bagIndex = state.bagIndex;
  let randomState = state.randomState;
  let nextInstanceId = state.nextInstanceId;
  let colorBag = state.colorBag;
  let colorBagIndex = state.colorBagIndex;
  let colorRandomState = state.colorRandomState;
  const tray: PieceInstance[] = [];

  for (let slot = 0; slot < 3; slot += 1) {
    if (bagIndex >= bag.length) {
      const shuffled = shufflePieceBag(randomState);
      bag = shuffled.bag;
      randomState = shuffled.state;
      bagIndex = 0;
    }
    if (colorBagIndex >= colorBag.length) {
      const shuffledColors = shuffleColorBag(colorRandomState);
      colorBag = shuffledColors.bag;
      colorRandomState = shuffledColors.state;
      colorBagIndex = 0;
    }

    const templateId = bag[bagIndex];
    const color = colorBag[colorBagIndex];
    if (!templateId) throw new Error("Piece bag did not contain a template at its draw index.");
    if (!color) throw new Error("Color bag did not contain a color at its draw index.");
    tray.push({
      instanceId: nextInstanceId,
      templateId,
      color,
      cells: normalizePieceCells(getPieceTemplate(templateId).cells),
      consumed: false,
    });
    nextInstanceId += 1;
    bagIndex += 1;
    colorBagIndex += 1;
  }

  return {
    tray,
    bag,
    bagIndex,
    randomState,
    nextInstanceId,
    colorBag,
    colorBagIndex,
    colorRandomState,
  };
}

export function createGameState(seed: number, bestScore = 0): GameState {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError("Run seed must be an unsigned 32-bit integer.");
  }
  if (!isBestScore(bestScore)) throw new RangeError("Best score must be a non-negative safe integer.");

  const shuffled = shufflePieceBag(seed >>> 0);
  const colorSeed = createColorSeed(seed);
  const shuffledColors = shuffleColorBag(colorSeed);
  const objectiveSeed = createObjectiveSeed(seed);
  const initial: Pick<GameState,
    "bag" | "bagIndex" | "randomState" | "nextInstanceId" |
    "colorBag" | "colorBagIndex" | "colorRandomState"
  > = {
    bag: shuffled.bag,
    bagIndex: 0,
    randomState: shuffled.state,
    nextInstanceId: 0,
    colorBag: shuffledColors.bag,
    colorBagIndex: 0,
    colorRandomState: shuffledColors.state,
  };
  const dealt = drawPieces(initial);
  const objectives = generateLevelObjectives(1, objectiveSeed);
  return {
    board: createEmptyBoard(),
    boardColors: createEmptyBoardColors(),
    tray: dealt.tray,
    placedPieces: [],
    score: 0,
    bestScore,
    seed: seed >>> 0,
    generatorVersion: GENERATOR_VERSION,
    randomState: dealt.randomState,
    bag: dealt.bag,
    bagIndex: dealt.bagIndex,
    colorRandomState: dealt.colorRandomState,
    colorBag: dealt.colorBag,
    colorBagIndex: dealt.colorBagIndex,
    colorGeneratorVersion: COLOR_GENERATOR_VERSION,
    objectiveRandomState: objectives.randomState,
    objectiveGeneratorVersion: OBJECTIVE_GENERATOR_VERSION,
    objectives: objectives.objectives,
    nextInstanceId: dealt.nextInstanceId,
    nextPlacementId: 1,
    rewardRandomState: createRewardSeed(seed),
    rewardGeneratorVersion: REWARD_GENERATOR_VERSION,
    abilityCharges: { rotate: 0, reverse: 0, erase: 0 },
    level: 1,
    levelReward: null,
    status: "ready",
    pausedFrom: null,
    hasProgress: false,
  };
}

export function startGame(state: GameState): GameState {
  if (state.status !== "ready") return state;
  return { ...state, status: evaluateActiveStatus(state) };
}

export function pauseGame(state: GameState): GameState {
  if (state.status !== "playing" && state.status !== "recovery" && state.status !== "level-complete") {
    return state;
  }
  return { ...state, pausedFrom: state.status, status: "paused" };
}

export function resumeGame(state: GameState): GameState {
  if (state.status !== "paused" || !state.pausedFrom) return state;
  return { ...state, status: state.pausedFrom, pausedFrom: null };
}

function awardLevelReward(
  state: GameState,
  completedLevel: number,
): { readonly abilityCharges: AbilityInventory; readonly rewardRandomState: number; readonly reward: LevelReward | null } {
  if (completedLevel % 10 !== 0) {
    return {
      abilityCharges: state.abilityCharges,
      rewardRandomState: state.rewardRandomState,
      reward: null,
    };
  }

  const standard: AbilityType[] = ["rotate", "reverse", "erase"];
  const random: AbilityType[] = [];
  let rewardRandomState = state.rewardRandomState;
  if (completedLevel % 50 === 0) {
    const abilities: readonly AbilityType[] = ["rotate", "reverse", "erase"];
    for (let award = 0; award < 2; award += 1) {
      const result = nextRandomInteger(rewardRandomState, abilities.length - 1);
      rewardRandomState = result.state;
      const ability = abilities[result.value];
      if (!ability) throw new Error("Reward generator returned an invalid ability index.");
      random.push(ability);
    }
  }

  const abilityCharges: { rotate: number; reverse: number; erase: number } = {
    rotate: state.abilityCharges.rotate,
    reverse: state.abilityCharges.reverse,
    erase: state.abilityCharges.erase,
  };
  for (const ability of [...standard, ...random]) {
    const next = abilityCharges[ability] + 1;
    if (!Number.isSafeInteger(next)) throw new RangeError("Ability charge count exceeded the safe integer range.");
    abilityCharges[ability] = next;
  }

  return {
    abilityCharges,
    rewardRandomState,
    reward: { completedLevel, standard, random },
  };
}

export function continueAfterLevel(state: GameState): GameState {
  if (state.status !== "level-complete") return state;
  if (!Number.isSafeInteger(state.level + 1)) throw new RangeError("Level exceeded the safe integer range.");
  const hasUnusedPiece = state.tray.some((piece) => !piece.consumed);
  const dealt = hasUnusedPiece ? {} : drawPieces(state);
  const nextObjectives = generateLevelObjectives(state.level + 1, state.objectiveRandomState);
  const nextState: GameState = {
    ...state,
    ...dealt,
    level: state.level + 1,
    objectives: nextObjectives.objectives,
    objectiveRandomState: nextObjectives.randomState,
    levelReward: null,
    pausedFrom: null,
  };
  return { ...nextState, status: evaluateActiveStatus(nextState) };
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

  if (piece.cells.some(({ x, y }) =>
    origin.x + x < 0 || origin.x + x >= BOARD_SIZE ||
    origin.y + y < 0 || origin.y + y >= BOARD_SIZE)) {
    return { accepted: false, reason: "out-of-bounds", state };
  }
  if (!canPlaceCells(state.board, piece.cells, origin)) {
    return { accepted: false, reason: "occupied", state };
  }

  if (!Number.isSafeInteger(state.nextPlacementId) || state.nextPlacementId < 1 ||
      state.nextPlacementId > 0xffff_ffff) {
    throw new RangeError("Placement ID exceeded the board ownership range.");
  }
  const placementId = state.nextPlacementId;
  const placedBoard = new Uint32Array(state.board);
  for (const cell of piece.cells) {
    placedBoard[(origin.y + cell.y) * BOARD_SIZE + origin.x + cell.x] = placementId;
  }

  const placedBoardColors = new Uint8Array(state.boardColors);
  for (const cell of piece.cells) {
    placedBoardColors[(origin.y + cell.y) * BOARD_SIZE + origin.x + cell.x] = colorIndex(piece.color);
  }
  const lines = findCompletedLines(placedBoard);
  const clearIndexes = getClearedCellIndexes(lines).filter((index) => placedBoard[index] !== 0);
  const clearedColors = countClearedColors(placedBoardColors, clearIndexes);
  const objectives = updateObjectiveProgress(state.objectives, clearedColors);
  const completedObjectiveColors = objectives.flatMap((objective, index) => {
    const previous = state.objectives[index];
    return previous && previous.cleared < previous.target && objective.cleared >= objective.target
      ? [objective.color]
      : [];
  });
  const cleared = clearCompletedLines(placedBoard, lines);
  const clearedBoardColors = new Uint8Array(placedBoardColors);
  for (const index of clearIndexes) clearedBoardColors[index] = 0;
  const levelCompleted = objectives.every((objective) => objective.cleared >= objective.target);
  const lineCount = lines.rows.length + lines.columns.length;
  const placementScore = calculatePlacementScore(piece.cells.length, lineCount);
  const score = Math.min(state.score + placementScore, Number.MAX_SAFE_INTEGER);
  const bestScore = Math.max(state.bestScore, score);
  const consumedTray = state.tray.map((candidate) =>
    candidate.instanceId === piece.instanceId ? { ...candidate, consumed: true } : candidate,
  );
  const trayCompleted = consumedTray.every((candidate) => candidate.consumed);
  const placedPiece: PlacedPieceRecord = {
    placementId,
    trayInstanceId: piece.instanceId,
    templateId: piece.templateId,
  };
  const placedPieces = [...state.placedPieces, placedPiece].filter((record) =>
    cleared.board.some((owner) => owner === record.placementId),
  );

  let nextState: GameState = {
    ...state,
    board: cleared.board,
    boardColors: clearedBoardColors,
    tray: consumedTray,
    placedPieces,
    nextPlacementId: placementId + 1,
    score,
    bestScore,
    hasProgress: true,
    levelReward: null,
    objectives,
  };
  let trayRefilled = false;

  if (levelCompleted) {
    const reward = awardLevelReward(nextState, state.level);
    nextState = {
      ...nextState,
      abilityCharges: reward.abilityCharges,
      rewardRandomState: reward.rewardRandomState,
      levelReward: reward.reward,
      status: "level-complete",
    };
  } else if (trayCompleted) {
    const dealt = drawPieces(nextState);
    nextState = { ...nextState, ...dealt };
    trayRefilled = true;
    nextState = { ...nextState, status: evaluateActiveStatus(nextState) };
  } else {
    nextState = { ...nextState, status: evaluateActiveStatus(nextState) };
  }

  return {
    accepted: true,
    state: nextState,
    lines,
    clearedCellCount: cleared.clearedCellCount,
    placementScore,
    becameBest: bestScore > state.bestScore,
    trayRefilled,
    trayCompleted,
    clearedColors,
    objectives,
    completedObjectiveColors,
    levelCompleted,
    gameOver: nextState.status === "completed",
  };
}

function useCharge(inventory: AbilityInventory, ability: AbilityType): AbilityInventory {
  if (!Number.isSafeInteger(inventory[ability]) || inventory[ability] < 0) {
    throw new RangeError("Ability charges must be non-negative safe integers.");
  }
  return { ...inventory, [ability]: inventory[ability] - 1 };
}

function transformPiece(
  state: GameState,
  instanceId: number,
  ability: "rotate" | "reverse",
  operation: (cells: readonly CellOffset[]) => readonly CellOffset[],
): AbilityResult {
  if (state.status !== "playing" && state.status !== "recovery") {
    return { accepted: false, reason: "game-not-active", state };
  }
  const piece = state.tray.find((candidate) => candidate.instanceId === instanceId && !candidate.consumed);
  if (!piece) return { accepted: false, reason: "piece-unavailable", state };
  if (state.abilityCharges[ability] <= 0) return { accepted: false, reason: "no-charges", state };
  const cells = normalizePieceCells(operation(piece.cells));
  if (pieceGeometryKey(cells) === pieceGeometryKey(piece.cells)) {
    return { accepted: false, reason: "no-change", state };
  }

  const tray = state.tray.map((candidate) =>
    candidate.instanceId === instanceId ? { ...candidate, cells } : candidate,
  );
  const updated: GameState = {
    ...state,
    tray,
    abilityCharges: useCharge(state.abilityCharges, ability),
  };
  const status = evaluateActiveStatus(updated);
  return {
    accepted: true,
    state: { ...updated, status },
    ability,
    gameOver: status === "completed",
  };
}

export function rotatePiece(state: GameState, instanceId: number): AbilityResult {
  return transformPiece(state, instanceId, "rotate", rotateCellsClockwise);
}

export function reversePiece(state: GameState, instanceId: number): AbilityResult {
  return transformPiece(state, instanceId, "reverse", mirrorCellsHorizontally);
}

export function erasePiece(state: GameState, placementId: number): AbilityResult {
  if (state.status !== "playing" && state.status !== "recovery") {
    return { accepted: false, reason: "game-not-active", state };
  }
  if (state.abilityCharges.erase <= 0) return { accepted: false, reason: "no-charges", state };
  const candidate = getEraseCandidates(state).find((piece) => piece.placementId === placementId);
  if (!candidate) return { accepted: false, reason: "piece-not-found", state };

  const board = new Uint32Array(state.board);
  const boardColors = new Uint8Array(state.boardColors);
  let changedCellCount = 0;
  for (let index = 0; index < board.length; index += 1) {
    if (board[index] === placementId) {
      board[index] = 0;
      boardColors[index] = 0;
      changedCellCount += 1;
    }
  }
  if (changedCellCount === 0) return { accepted: false, reason: "piece-not-found", state };

  const updated: GameState = {
    ...state,
    board,
    boardColors,
    placedPieces: state.placedPieces.filter((piece) => piece.placementId !== placementId),
    abilityCharges: useCharge(state.abilityCharges, "erase"),
  };
  const status = evaluateActiveStatus(updated);
  return {
    accepted: true,
    state: { ...updated, status },
    changedCellCount,
    ability: "erase",
    gameOver: status === "completed",
  };
}

export function endRun(state: GameState): GameState {
  if (state.status !== "recovery" && state.status !== "playing" && state.status !== "level-complete") {
    return state;
  }
  return { ...state, status: "completed", pausedFrom: null };
}

export function pieceCellCount(templateId: PieceTemplateId): number {
  return getPieceTemplate(templateId).cells.length;
}

export function getPieceIds(): readonly PieceTemplateId[] {
  return PIECE_TEMPLATES.map((template) => template.id);
}
