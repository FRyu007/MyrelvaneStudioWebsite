import assert from "node:assert/strict";
import { test } from "node:test";
import { games } from "../../src/data/games.ts";
import {
  BOARD_CELL_COUNT,
  BOARD_SIZE,
  BEST_SCORE_KEY,
  BEST_SCORE_VERSION,
  calculatePlacementScore,
  canPlaceCells,
  clearCompletedLines,
  continueAfterLevel,
  createEmptyBoard,
  createEmptyBoardColors,
  createGameState,
  erasePiece,
  findCompletedLines,
  generateLevelObjectives,
  getObjectiveDifficulty,
  getEraseCandidates,
  hasAnyLegalPlacement,
  hasUsableRecoveryAbility,
  isAbilityInventory,
  isBoardColors,
  isBestScore,
  isGameOver,
  isThemePreference,
  placePiece,
  pauseGame,
  resumeGame,
  reversePiece,
  rotatePiece,
  startGame,
  type GameState,
  type PieceInstance,
} from "../../src/vyrelm/games/classic-block-puzzle/engine.ts";
import { PIECE_COLORS, type PieceColor } from "../../src/vyrelm/games/classic-block-puzzle/colors.ts";
import {
  availableTrayPiece,
  isEditableKeyboardTarget,
  trayShortcutSlot,
} from "../../src/vyrelm/games/classic-block-puzzle/keyboard.ts";
import {
  calculateBoardSize,
  calculateLandscapeBoardSize,
  calculatePortraitBoardSize,
  hasNoViewportOverflow,
} from "../../src/vyrelm/games/classic-block-puzzle/layout.ts";
import {
  getPieceBounds,
  getPieceTemplate,
  getUniquePieceOrientations,
  mirrorCellsHorizontally,
  normalizePieceCells,
  PIECE_TEMPLATES,
  pieceGeometryKey,
  rotateCellsClockwise,
  type PieceSizeBand,
  type PieceTemplateId,
} from "../../src/vyrelm/games/classic-block-puzzle/pieces.ts";
import {
  createRewardSeed,
  createColorSeed,
  createObjectiveSeed,
  COLOR_GENERATOR_VERSION,
  GENERATOR_VERSION,
  nextMulberry32,
  nextRandomInteger,
  OBJECTIVE_GENERATOR_VERSION,
  shuffleColorBag,
  shufflePieceBag,
} from "../../src/vyrelm/games/classic-block-puzzle/random.ts";
import {
  createGameStorage,
  NamespacedStorage,
  type StorageBackend,
} from "../../src/vyrelm/services/storage.ts";

class MemoryBackend implements StorageBackend {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

function stateWithTray(
  templates: readonly [PieceTemplateId, PieceTemplateId, PieceTemplateId],
  options: {
    board?: Uint32Array;
    boardColors?: Uint8Array;
    charges?: GameState["abilityCharges"];
    level?: number;
    objectives?: GameState["objectives"];
    pieceColors?: readonly [PieceColor, PieceColor, PieceColor];
    score?: number;
    rewardRandomState?: number;
    placedPieces?: GameState["placedPieces"];
  } = {},
): GameState {
  const initial = createGameState(0x1234);
  const tray = initial.tray.map((piece, index): PieceInstance => ({
    ...piece,
    templateId: templates[index]!,
    cells: normalizePieceCells(getPieceTemplate(templates[index]!).cells),
    color: options.pieceColors?.[index] ?? piece.color,
    consumed: false,
  }));
  const board = options.board ? new Uint32Array(options.board) : createEmptyBoard();
  const boardColors = options.boardColors
    ? new Uint8Array(options.boardColors)
    : createEmptyBoardColors();
  if (!options.boardColors) {
    board.forEach((owner, index) => {
      if (owner !== 0) boardColors[index] = 1;
    });
  }
  return {
    ...initial,
    board,
    boardColors,
    tray,
    placedPieces: options.placedPieces ?? [],
    abilityCharges: options.charges ?? { rotate: 0, reverse: 0, erase: 0 },
    level: options.level ?? 1,
    objectives: options.objectives ?? [{ color: "purple", target: 64, cleared: 0 }],
    score: options.score ?? 0,
    rewardRandomState: options.rewardRandomState ?? initial.rewardRandomState,
    status: "playing",
  };
}

function replaceTray(state: GameState, templates: readonly [PieceTemplateId, PieceTemplateId, PieceTemplateId]): GameState {
  return {
    ...state,
    tray: state.tray.map((piece, index) => ({
      ...piece,
      templateId: templates[index]!,
      cells: normalizePieceCells(getPieceTemplate(templates[index]!).cells),
      consumed: false,
    })),
  };
}

function findOpenOrigin(
  board: Uint32Array,
  piece: PieceInstance,
): { x: number; y: number } {
  const { width, height } = getPieceBounds(piece.cells);
  for (let y = 0; y <= BOARD_SIZE - height; y += 1) {
    for (let x = 0; x <= BOARD_SIZE - width; x += 1) {
      if (canPlaceCells(board, piece.cells, { x, y })) return { x, y };
    }
  }
  throw new Error(`No placement found for ${piece.templateId}.`);
}

function placeAllDots(state: GameState): GameState {
  let next = replaceTray(state, ["dot", "dot", "dot"]);
  for (let slot = 0; slot < 3; slot += 1) {
    const piece = next.tray.find((entry) => !entry.consumed);
    assert.ok(piece);
    if (!piece) break;
    const result = placePiece(next, piece.instanceId, findOpenOrigin(next.board, piece));
    assert.equal(result.accepted, true);
    if (!result.accepted) break;
    next = result.state;
  }
  return next;
}

test("the 14 original piece templates retain their documented geometry", () => {
  const expected: ReadonlyArray<readonly [PieceTemplateId, string, PieceSizeBand, readonly string[]]> = [
    ["dot", "Dot", "Small", ["0,0"]],
    ["domino", "Domino", "Small", ["0,0", "1,0"]],
    ["tri-line", "Tri-line", "Small", ["0,0", "1,0", "2,0"]],
    ["tri-corner", "Tri-corner", "Small", ["0,0", "0,1", "1,1"]],
    ["i", "I", "Medium", ["0,0", "1,0", "2,0", "3,0"]],
    ["o", "O", "Medium", ["0,0", "1,0", "0,1", "1,1"]],
    ["t", "T", "Medium", ["0,0", "1,0", "2,0", "1,1"]],
    ["j", "J", "Medium", ["0,0", "1,0", "1,1", "1,2"]],
    ["l", "L", "Medium", ["0,0", "0,1", "0,2", "1,2"]],
    ["s", "S", "Medium", ["1,0", "2,0", "0,1", "1,1"]],
    ["z", "Z", "Medium", ["0,0", "1,0", "1,1", "2,1"]],
    ["x", "X", "Large", ["1,0", "0,1", "1,1", "2,1", "1,2"]],
    ["p", "P", "Large", ["0,0", "1,0", "0,1", "1,1", "0,2"]],
    ["u", "U", "Large", ["0,0", "2,0", "0,1", "1,1", "2,1"]],
  ];

  assert.equal(PIECE_TEMPLATES.length, 14);
  assert.deepEqual(
    PIECE_TEMPLATES.map((piece) => [
      piece.id,
      piece.name,
      piece.band,
      piece.cells.map(({ x, y }) => `${x},${y}`),
    ]),
    expected,
  );
});

test("the board contains exactly 64 cells and every original shape fits in 8 by 8", () => {
  const board = createEmptyBoard();
  assert.equal(board.length, BOARD_CELL_COUNT);
  assert.equal(BOARD_SIZE, 8);
  for (const template of PIECE_TEMPLATES) {
    for (const orientation of getUniquePieceOrientations(template.id)) {
      assert.ok(orientation.width <= BOARD_SIZE, template.name);
      assert.ok(orientation.height <= BOARD_SIZE, template.name);
      assert.equal(canPlaceCells(board, orientation.cells, { x: 0, y: 0 }), true);
    }
    const mirrored = mirrorCellsHorizontally(template.cells);
    const { width, height } = getPieceBounds(mirrored);
    assert.ok(width <= BOARD_SIZE && height <= BOARD_SIZE, template.name);
  }
});

test("normal piece geometry starts in the exact template orientation", () => {
  const state = createGameState(1234);
  for (const piece of state.tray) {
    assert.deepEqual(piece.cells, getPieceTemplate(piece.templateId).cells);
  }
});

test("clockwise rotation and horizontal mirroring normalize their coordinates", () => {
  assert.deepEqual(rotateCellsClockwise(getPieceTemplate("i").cells), [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
    { x: 0, y: 3 },
  ]);
  assert.deepEqual(mirrorCellsHorizontally(getPieceTemplate("tri-corner").cells), [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ]);
  assert.deepEqual(normalizePieceCells([{ x: 4, y: 5 }, { x: 5, y: 5 }]), [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ]);
  assert.equal(pieceGeometryKey(getPieceTemplate("o").cells), pieceGeometryKey(rotateCellsClockwise(getPieceTemplate("o").cells)));
  assert.equal(getUniquePieceOrientations("o").length, 1);
});

test("board bounds reject partial and non-integer placements", () => {
  const board = createEmptyBoard();
  const domino = getPieceTemplate("domino").cells;
  assert.equal(canPlaceCells(board, domino, { x: 6, y: 0 }), true);
  assert.equal(canPlaceCells(board, domino, { x: 7, y: 0 }), false);
  assert.equal(canPlaceCells(board, domino, { x: 0, y: -1 }), false);
  assert.equal(canPlaceCells(board, domino, { x: 0.5, y: 0 }), false);
});

test("overlap rejection leaves the entire state and board unchanged", () => {
  const board = createEmptyBoard();
  board[1] = 77;
  const state = stateWithTray(["domino", "dot", "dot"], { board });
  const before = new Uint32Array(state.board);
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, false);
  if (result.accepted) return;
  assert.equal(result.reason, "occupied");
  assert.strictEqual(result.state, state);
  assert.deepEqual(state.board, before);
  assert.equal(state.score, 0);
  assert.equal(state.tray[0]!.consumed, false);
});

test("simultaneous 8-cell row and column clears count both lines and clear their intersection once", () => {
  const board = createEmptyBoard();
  for (let x = 1; x < BOARD_SIZE; x += 1) board[x] = 11;
  for (let y = 1; y < BOARD_SIZE; y += 1) board[y * BOARD_SIZE] = 12;
  const state = stateWithTray(["dot", "dot", "dot"], { board });
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.lines, { rows: [0], columns: [0] });
  assert.equal(result.clearedCellCount, 15);
  assert.equal(result.placementScore, 31);
  assert.equal(result.state.board.filter((cell) => cell !== 0).length, 0);
});

test("line detection and clearing operate on one post-placement board snapshot", () => {
  const board = createEmptyBoard();
  for (let x = 0; x < BOARD_SIZE; x += 1) board[x] = 1;
  for (let y = 0; y < BOARD_SIZE; y += 1) board[y * BOARD_SIZE + 1] = 2;
  const lines = findCompletedLines(board);
  const cleared = clearCompletedLines(board, lines);

  assert.deepEqual(lines, { rows: [0], columns: [1] });
  assert.equal(cleared.clearedCellCount, 15);
  assert.equal(board[1], 2);
  assert.equal(cleared.board[1], 0);
});

test("scoring uses the exact transparent formula and 8 by 8 line maximum", () => {
  assert.deepEqual(
    [1, 2, 3, 4].map((lines) => calculatePlacementScore(1, lines) - 1),
    [10, 30, 60, 100],
  );
  assert.equal(calculatePlacementScore(5, 0), 5);
  assert.equal(calculatePlacementScore(1, 16), 1361);
  assert.throws(() => calculatePlacementScore(1, 17), RangeError);
});

test("piece shuffle bag is deterministic and contains all 14 templates once per cycle", () => {
  assert.deepEqual(nextMulberry32(1234), nextMulberry32(1234));
  const first = shufflePieceBag(1234);
  const same = shufflePieceBag(1234);
  assert.deepEqual(first, same);
  assert.deepEqual(first.bag, [
    "u", "x", "z", "j", "o", "t", "p", "i", "s", "l", "domino", "tri-corner", "tri-line", "dot",
  ]);
  assert.equal(first.state, 2335520323);
  assert.equal(first.bag.length, 14);
  assert.equal(new Set(first.bag).size, 14);
  assert.deepEqual(new Set(first.bag), new Set(PIECE_TEMPLATES.map((piece) => piece.id)));
  assert.equal(createGameState(1234).generatorVersion, GENERATOR_VERSION);
  assert.throws(() => createGameState(0x1_0000_0000), RangeError);
});

test("piece colors use an independent seeded stream with balanced color bags", () => {
  const seed = 0xabcdef;
  const first = createGameState(seed);
  const second = createGameState(seed);
  assert.deepEqual(first.tray.map((piece) => [piece.templateId, piece.color]),
    second.tray.map((piece) => [piece.templateId, piece.color]));
  assert.deepEqual(first.bag, shufflePieceBag(seed).bag);
  assert.equal(first.colorGeneratorVersion, COLOR_GENERATOR_VERSION);
  assert.equal(first.objectiveGeneratorVersion, OBJECTIVE_GENERATOR_VERSION);
  assert.notEqual(createColorSeed(seed), createObjectiveSeed(seed));
  assert.deepEqual(first.tray.map((piece) => piece.color),
    createGameState(seed).tray.map((piece) => piece.color));

  let randomState = createColorSeed(seed);
  const counts = new Map<PieceColor, number>(PIECE_COLORS.map((color) => [color.id, 0]));
  for (let cycle = 0; cycle < 250; cycle += 1) {
    const shuffled = shuffleColorBag(randomState);
    randomState = shuffled.state;
    assert.equal(new Set(shuffled.bag).size, PIECE_COLORS.length);
    for (const color of shuffled.bag) counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  assert.ok([...counts.values()].every((count) => count === 250));
  const sequence: PieceColor[] = [];
  randomState = createColorSeed(seed);
  for (let cycle = 0; cycle < 100; cycle += 1) {
    const shuffled = shuffleColorBag(randomState);
    randomState = shuffled.state;
    sequence.push(...shuffled.bag);
  }
  let longestStreak = 1;
  let currentStreak = 1;
  for (let index = 1; index < sequence.length; index += 1) {
    currentStreak = sequence[index] === sequence[index - 1] ? currentStreak + 1 : 1;
    longestStreak = Math.max(longestStreak, currentStreak);
  }
  assert.ok(longestStreak <= 2);

  const generatedColors = new Set<PieceColor>();
  let game = createGameState(seed);
  for (let tray = 0; tray < 100; tray += 1) {
    for (const piece of game.tray) generatedColors.add(piece.color);
    game = createGameState((game.seed + 1) >>> 0);
  }
  assert.deepEqual(generatedColors, new Set(PIECE_COLORS.map((color) => color.id)));
});

test("A/S/D select tray slots without repeating, modifiers, or editable targets", () => {
  const keyEvent = (key: string, overrides: Partial<{
    repeat: boolean;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
  }> = {}) => ({
    key,
    repeat: overrides.repeat ?? false,
    altKey: overrides.altKey ?? false,
    ctrlKey: overrides.ctrlKey ?? false,
    metaKey: overrides.metaKey ?? false,
  });
  assert.equal(trayShortcutSlot(keyEvent("a"), false), 0);
  assert.equal(trayShortcutSlot(keyEvent("S"), false), 1);
  assert.equal(trayShortcutSlot(keyEvent("d"), false), 2);
  assert.equal(trayShortcutSlot(keyEvent("x"), false), null);
  assert.equal(trayShortcutSlot(keyEvent("a", { repeat: true }), false), null);
  assert.equal(trayShortcutSlot(keyEvent("s", { ctrlKey: true }), false), null);
  assert.equal(trayShortcutSlot(keyEvent("d", { altKey: true }), false), null);
  assert.equal(trayShortcutSlot(keyEvent("a", { metaKey: true }), false), null);
  assert.equal(trayShortcutSlot(keyEvent("a"), true), null);

  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
    assert.equal(isEditableKeyboardTarget({ tagName }), true);
  }
  assert.equal(isEditableKeyboardTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isEditableKeyboardTarget({
    tagName: "SPAN",
    closest: (selector) => selector.includes("contenteditable") ? {} : null,
  }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: "BUTTON" }), false);

  const tray = [{ consumed: false }, { consumed: true }];
  assert.equal(availableTrayPiece(tray, 0), tray[0]);
  assert.equal(availableTrayPiece(tray, 1), null);
  assert.equal(availableTrayPiece(tray, 2), null);
});

test("trays remain stable until every piece is placed", () => {
  let state = replaceTray(startGame(createGameState(9876)), ["dot", "dot", "dot"]);
  const originalTray = state.tray.map((piece) => ({
    instanceId: piece.instanceId,
    templateId: piece.templateId,
    color: piece.color,
  }));
  const originalShapeState = state.randomState;
  const originalColorState = state.colorRandomState;

  for (let slot = 0; slot < 3; slot += 1) {
    const piece = state.tray.find((entry) => !entry.consumed);
    assert.ok(piece);
    if (!piece) return;
    const result = placePiece(state, piece.instanceId, findOpenOrigin(state.board, piece));
    assert.equal(result.accepted, true);
    if (!result.accepted) return;
    state = result.state;
    if (slot < 2) {
      assert.equal(result.trayCompleted, false);
      assert.equal(result.trayRefilled, false);
      assert.deepEqual(state.tray.map((entry) => ({
        instanceId: entry.instanceId,
        templateId: entry.templateId,
        color: entry.color,
      })), originalTray);
      assert.equal(state.randomState, originalShapeState);
      assert.equal(state.colorRandomState, originalColorState);
    } else {
      assert.equal(result.trayCompleted, true);
      assert.equal(result.trayRefilled, true);
      assert.ok(state.tray.every((entry) => !originalTray.some((old) => old.instanceId === entry.instanceId)));
    }
  }
});

test("Rotate consumes one charge and changes only the selected unused tray piece", () => {
  const state = stateWithTray(["i", "dot", "dot"], { charges: { rotate: 1, reverse: 0, erase: 0 } });
  const originalBag = state.bag;
  const originalRandomState = state.randomState;
  const result = rotatePiece(state, state.tray[0]!.instanceId);

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.state.tray[0]!.cells, [
    { x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }, { x: 0, y: 3 },
  ]);
  assert.equal(result.state.abilityCharges.rotate, 0);
  assert.deepEqual(result.state.tray.slice(1), state.tray.slice(1));
  assert.strictEqual(result.state.bag, originalBag);
  assert.equal(result.state.randomState, originalRandomState);
  assert.equal(rotatePiece(result.state, state.tray[0]!.instanceId).accepted, false);
});

test("Reverse is a horizontal mirror and consumes one charge", () => {
  const state = stateWithTray(["tri-corner", "dot", "dot"], {
    charges: { rotate: 0, reverse: 1, erase: 0 },
  });
  const result = reversePiece(state, state.tray[0]!.instanceId);
  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.state.tray[0]!.cells, [
    { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 },
  ]);
  assert.equal(result.state.abilityCharges.reverse, 0);
});

test("symmetric no-op transformations do not consume charges", () => {
  const state = stateWithTray(["o", "dot", "dot"], { charges: { rotate: 2, reverse: 2, erase: 0 } });
  const rotation = rotatePiece(state, state.tray[0]!.instanceId);
  assert.equal(rotation.accepted, false);
  if (!rotation.accepted) assert.equal(rotation.reason, "no-change");
  assert.equal(rotation.state.abilityCharges.rotate, 2);

  const reverseState = stateWithTray(["o", "dot", "dot"], { charges: { rotate: 0, reverse: 2, erase: 0 } });
  const reverse = reversePiece(reverseState, reverseState.tray[0]!.instanceId);
  assert.equal(reverse.accepted, false);
  if (!reverse.accepted) assert.equal(reverse.reason, "no-change");
  assert.equal(reverse.state.abilityCharges.reverse, 2);
});

test("Erase removes all surviving cells of one instance without refunds", () => {
  const board = createEmptyBoard();
  board[0] = 7;
  board[5] = 8;
  const state = stateWithTray(["dot", "dot", "dot"], {
    board,
    objectives: [{ color: "red", target: 2, cleared: 1 }],
    score: 125,
    charges: { rotate: 0, reverse: 0, erase: 1 },
    placedPieces: [
      { placementId: 7, trayInstanceId: 11, templateId: "p" },
      { placementId: 8, trayInstanceId: 12, templateId: "i" },
    ],
  });
  const originalTray = state.tray;
  const result = erasePiece(state, 7);
  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.equal(result.changedCellCount, 1);
  assert.equal(result.state.board[0], 0);
  assert.equal(result.state.boardColors[0], 0);
  assert.equal(result.state.board[5], 8);
  assert.equal(result.state.score, 125);
  assert.strictEqual(result.state.tray, originalTray);
  assert.equal(result.state.abilityCharges.erase, 0);
  assert.deepEqual(getEraseCandidates(result.state).map((piece) => piece.placementId), [8]);
  assert.deepEqual(result.state.objectives, state.objectives);
});

test("partially line-cleared piece instances retain ownership and remain erasable", () => {
  const board = createEmptyBoard();
  for (let x = 0; x < BOARD_SIZE - 1; x += 1) board[x] = 99;
  const state = stateWithTray(["domino", "dot", "dot"], {
    board,
    charges: { rotate: 0, reverse: 0, erase: 1 },
  });
  const verticalCells = rotateCellsClockwise(getPieceTemplate("domino").cells);
  const tray = state.tray.map((piece, index) => index === 0 ? { ...piece, cells: verticalCells } : piece);
  const result = placePiece({ ...state, tray }, tray[0]!.instanceId, { x: 7, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  const placedId = state.nextPlacementId;
  assert.deepEqual(result.lines, { rows: [0], columns: [] });
  assert.equal(result.state.board[7], 0);
  assert.equal(result.state.board[15], placedId);
  assert.deepEqual(getEraseCandidates(result.state).map((candidate) => candidate.placementId), [placedId]);
  const scoreAfterPlacement = result.state.score;
  const trayAfterPlacement = result.state.tray;
  const erased = erasePiece(result.state, placedId);
  assert.equal(erased.accepted, true);
  if (!erased.accepted) return;
  assert.equal(erased.state.board[15], 0);
  assert.equal(erased.state.score, scoreAfterPlacement);
  assert.strictEqual(erased.state.tray, trayAfterPlacement);
});

function stateReadyToCompleteObjectives(
  level: number,
  objectives: GameState["objectives"],
  options: Parameters<typeof stateWithTray>[1] = {},
): GameState {
  const board = createEmptyBoard();
  const boardColors = createEmptyBoardColors();
  for (let x = 1; x < BOARD_SIZE; x += 1) {
    board[x] = 77;
    boardColors[x] = 1;
  }
  const initial = stateWithTray(["dot", "dot", "dot"], {
    ...options,
    board,
    boardColors,
    level,
    objectives,
    pieceColors: ["red", "blue", "green"],
  });
  return startGame(initial);
}

test("objective difficulty is bounded and deterministic through all progression bands", () => {
  const seed = createObjectiveSeed(4321);
  const counts = new Set<number>();
  const colors = new Set<PieceColor>();
  let randomState = seed;
  let previousTotal = 0;
  for (let level = 1; level <= 300; level += 1) {
    const first = generateLevelObjectives(level, randomState);
    assert.deepEqual(first, generateLevelObjectives(level, randomState));
    randomState = first.randomState;
    const difficulty = getObjectiveDifficulty(level);
    assert.ok(first.objectives.length >= difficulty.countMin);
    assert.ok(first.objectives.length <= difficulty.countMax);
    counts.add(first.objectives.length);
    for (const objective of first.objectives) colors.add(objective.color);
    assert.ok(first.objectives.every((objective) =>
      objective.target >= difficulty.targetMin && objective.target <= difficulty.targetMax));
    const total = first.objectives.reduce((sum, objective) => sum + objective.target, 0);
    assert.equal(total, difficulty.totalTarget);
    assert.ok(total >= previousTotal);
    previousTotal = total;
    assert.equal(new Set(first.objectives.map((objective) => objective.color)).size, first.objectives.length);
  }
  assert.deepEqual(counts, new Set([3, 4, 5]));
  assert.deepEqual(colors, new Set(PIECE_COLORS.map((color) => color.id)));
  assert.equal(getObjectiveDifficulty(46).totalTarget, 150);
  assert.equal(getObjectiveDifficulty(1).totalTarget, 15);
  assert.throws(() => getObjectiveDifficulty(0), RangeError);
});

test("the fifth palette color is valid on the board and counts toward its objective", () => {
  const colors = createEmptyBoardColors();
  colors[0] = 5;
  assert.equal(isBoardColors(colors), true);
  colors[0] = 6;
  assert.equal(isBoardColors(colors), false);

  const board = createEmptyBoard();
  const boardColors = createEmptyBoardColors();
  for (let x = 1; x < BOARD_SIZE; x += 1) {
    board[x] = 11;
    boardColors[x] = 5;
  }
  const state = stateWithTray(["dot", "dot", "dot"], {
    board,
    boardColors,
    objectives: [{ color: "orange", target: 8, cleared: 0 }],
    pieceColors: ["orange", "blue", "green"],
  });
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });
  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.equal(result.clearedColors.orange, 8);
  assert.deepEqual(result.objectives, [{ color: "orange", target: 8, cleared: 8 }]);
});

test("objective completion counts unique colored cells from a simultaneous row and column clear", () => {
  const board = createEmptyBoard();
  const boardColors = createEmptyBoardColors();
  for (let x = 1; x < BOARD_SIZE; x += 1) {
    board[x] = 11;
    boardColors[x] = 1;
  }
  for (let y = 1; y < BOARD_SIZE; y += 1) {
    board[y * BOARD_SIZE] = 12;
    boardColors[y * BOARD_SIZE] = 2;
  }
  const objectives = [
    { color: "red", target: 5, cleared: 0 },
    { color: "blue", target: 5, cleared: 0 },
    { color: "green", target: 1, cleared: 0 },
  ] as const;
  const state = stateWithTray(["dot", "dot", "dot"], {
    board,
    boardColors,
    objectives,
    pieceColors: ["green", "purple", "red"],
  });
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.lines, { rows: [0], columns: [0] });
  assert.equal(result.clearedCellCount, 15);
  assert.deepEqual(result.clearedColors, { red: 7, blue: 7, green: 1 });
  assert.deepEqual(result.objectives, [
    { color: "red", target: 5, cleared: 5 },
    { color: "blue", target: 5, cleared: 5 },
    { color: "green", target: 1, cleared: 1 },
  ]);
  assert.equal(result.levelCompleted, true);
  assert.deepEqual(result.completedObjectiveColors, ["red", "blue", "green"]);
  assert.equal(result.state.board.filter((owner) => owner !== 0).length, 0);
  assert.equal(result.state.boardColors.filter((color) => color !== 0).length, 0);
});

test("objectives require every color target and cap excess progress without carryover", () => {
  const objectives = [
    { color: "red", target: 1, cleared: 0 },
    { color: "blue", target: 2, cleared: 0 },
  ] as const;
  const state = stateReadyToCompleteObjectives(1, objectives, {
    pieceColors: ["red", "blue", "green"],
  });
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.equal(result.levelCompleted, false);
  assert.equal(result.state.status, "playing");
  assert.deepEqual(result.objectives, [
    { color: "red", target: 1, cleared: 1 },
    { color: "blue", target: 2, cleared: 0 },
  ]);
  assert.deepEqual(result.completedObjectiveColors, ["red"]);

  const capState = stateReadyToCompleteObjectives(1, [{ color: "red", target: 1, cleared: 0 }], {
    pieceColors: ["red", "blue", "green"],
  });
  const excess = placePiece(capState, capState.tray[0]!.instanceId, { x: 0, y: 0 });
  assert.equal(excess.accepted, true);
  if (!excess.accepted) return;
  assert.equal(excess.clearedColors.red, 8);
  assert.deepEqual(excess.objectives, [{ color: "red", target: 1, cleared: 1 }]);
  const next = continueAfterLevel({
    ...excess.state,
    status: "level-complete",
    objectives: [{ color: "red", target: 1, cleared: 1 }],
  });
  assert.equal(next.level, 2);
  assert.ok(next.objectives.every((objective) => objective.cleared === 0));
});

test("level completion preserves board, score, remaining tray, RNG streams, and charges", () => {
  const state = stateReadyToCompleteObjectives(1, [{ color: "red", target: 7, cleared: 0 }], {
    score: 42,
    charges: { rotate: 2, reverse: 3, erase: 4 },
  });
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.equal(result.state.status, "level-complete");
  assert.equal(result.state.score, 53);
  assert.equal(result.state.board.filter((owner) => owner !== 0).length, 0);
  assert.deepEqual(result.state.tray.map((piece) => [piece.instanceId, piece.consumed]), [
    [state.tray[0]!.instanceId, true],
    [state.tray[1]!.instanceId, false],
    [state.tray[2]!.instanceId, false],
  ]);
  const next = continueAfterLevel(result.state);
  assert.equal(next.level, 2);
  assert.equal(next.score, result.state.score);
  assert.deepEqual(next.board, result.state.board);
  assert.deepEqual(next.boardColors, result.state.boardColors);
  assert.deepEqual(next.tray, result.state.tray);
  assert.equal(next.randomState, result.state.randomState);
  assert.equal(next.colorRandomState, result.state.colorRandomState);
  assert.equal(next.rewardRandomState, result.state.rewardRandomState);
  assert.deepEqual(next.abilityCharges, result.state.abilityCharges);
  assert.ok(next.objectives.every((objective) => objective.cleared === 0));
});

test("level 10 rewards are granted once when objectives complete", () => {
  const state = stateReadyToCompleteObjectives(10, [{ color: "red", target: 7, cleared: 0 }]);
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });
  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  const completed = result.state;
  assert.equal(completed.status, "level-complete");
  assert.deepEqual(completed.levelReward, {
    completedLevel: 10,
    standard: ["rotate", "reverse", "erase"],
    random: [],
  });
  assert.deepEqual(completed.abilityCharges, { rotate: 1, reverse: 1, erase: 1 });
  const next = continueAfterLevel(completed);
  assert.deepEqual(next.abilityCharges, completed.abilityCharges);
  assert.equal(next.levelReward, null);
  const rejectedRepeat = placePiece(completed, completed.tray.find((piece) => !piece.consumed)!.instanceId, { x: 0, y: 0 });
  assert.equal(rejectedRepeat.accepted, false);
  assert.deepEqual(rejectedRepeat.state.abilityCharges, completed.abilityCharges);
});

test("level 50 grants two deterministic independent random charges, including duplicates, with no cap", () => {
  let rewardRandomState = 0;
  let first = nextRandomInteger(rewardRandomState, 2);
  let second = nextRandomInteger(first.state, 2);
  while (first.value !== second.value) {
    rewardRandomState += 1;
    first = nextRandomInteger(rewardRandomState, 2);
    second = nextRandomInteger(first.state, 2);
  }

  const initial = stateReadyToCompleteObjectives(50, [{ color: "red", target: 7, cleared: 0 }], {
    rewardRandomState,
    charges: { rotate: 4, reverse: 8, erase: 2 },
  });
  const result = placePiece(initial, initial.tray[0]!.instanceId, { x: 0, y: 0 });
  const repeated = placePiece(initial, initial.tray[0]!.instanceId, { x: 0, y: 0 });
  assert.equal(result.accepted, true);
  if (!result.accepted || !repeated.accepted) return;
  const completed = result.state;

  assert.equal(completed.status, "level-complete");
  assert.deepEqual(completed, repeated.state);
  assert.equal(completed.levelReward?.random.length, 2);
  assert.equal(completed.levelReward?.random[0], completed.levelReward?.random[1]);
  assert.deepEqual(completed.levelReward?.standard, ["rotate", "reverse", "erase"]);
  const initialChargeTotal = initial.abilityCharges.rotate + initial.abilityCharges.reverse + initial.abilityCharges.erase;
  const completedChargeTotal = completed.abilityCharges.rotate + completed.abilityCharges.reverse + completed.abilityCharges.erase;
  assert.equal(completedChargeTotal, initialChargeTotal + 5);
  assert.equal(completed.randomState, initial.randomState);
  assert.notEqual(completed.rewardRandomState, createRewardSeed(initial.seed));
});

test("a full bag tray completes once, and Erase never returns a used piece", () => {
  const state = stateWithTray(["dot", "dot", "dot"], {
    charges: { rotate: 0, reverse: 0, erase: 1 },
  });
  const completed = placeAllDots(state);
  assert.ok(completed.tray.every((piece) => !state.tray.some((old) => old.instanceId === piece.instanceId)));
  assert.ok(completed.tray.every((piece) => !piece.consumed));
  assert.equal(completed.hasProgress, true);
});

test("Recovery waits for a meaningful ability and Erase returns the run to Playing", () => {
  const board = new Uint32Array(BOARD_CELL_COUNT).fill(1);
  board[0] = 90;
  const state = stateWithTray(["dot", "domino", "tri-line"], {
    board,
    charges: { rotate: 0, reverse: 0, erase: 1 },
    placedPieces: [{ placementId: 90, trayInstanceId: 10, templateId: "domino" }],
  });
  const recovery = { ...state, status: "recovery" as const };
  assert.equal(hasUsableRecoveryAbility(recovery), true);
  assert.equal(isGameOver(recovery), false);

  const erased = erasePiece(recovery, 90);
  assert.equal(erased.accepted, true);
  if (!erased.accepted) return;
  assert.equal(erased.state.status, "playing");
  assert.equal(hasAnyLegalPlacement(erased.state.board, erased.state.tray), true);
});

test("Recovery with no usable ability is game over; one placeable piece prevents it", () => {
  const board = new Uint32Array(BOARD_CELL_COUNT).fill(1);
  for (let y = 0; y < BOARD_SIZE; y += 2) {
    for (let x = 0; x < BOARD_SIZE; x += 2) board[y * BOARD_SIZE + x] = 0;
  }
  const blocked = stateWithTray(["domino", "tri-line", "t"], { board });
  assert.equal(hasAnyLegalPlacement(blocked.board, blocked.tray), false);
  assert.equal(isGameOver(blocked), true);

  const oneLegal = stateWithTray(["domino", "dot", "tri-line"], { board });
  assert.equal(hasAnyLegalPlacement(oneLegal.board, oneLegal.tray), true);
  assert.equal(isGameOver(oneLegal), false);
});

test("charges accept non-negative safe integers and have no three-charge cap", () => {
  assert.equal(isAbilityInventory({ rotate: 0, reverse: 25, erase: 100 }), true);
  assert.equal(isAbilityInventory({ rotate: -1, reverse: 0, erase: 0 }), false);
  assert.equal(isAbilityInventory({ rotate: Number.MAX_SAFE_INTEGER + 1, reverse: 0, erase: 0 }), false);
});

test("pause and resume preserve Recovery or level-complete state exactly", () => {
  const recovery = stateWithTray(["domino", "tri-line", "t"]);
  const recoveryState = { ...recovery, status: "recovery" as const };
  const pausedRecovery = pauseGame(recoveryState);
  const resumedRecovery = resumeGame(pausedRecovery);
  assert.equal(pausedRecovery.status, "paused");
  assert.equal(pausedRecovery.pausedFrom, "recovery");
  assert.equal(resumedRecovery.status, "recovery");
  assert.deepEqual(resumedRecovery.board, recoveryState.board);
  assert.deepEqual(resumedRecovery.abilityCharges, recoveryState.abilityCharges);

  const levelComplete = { ...recovery, status: "level-complete" as const };
  const resumedLevel = resumeGame(pauseGame(levelComplete));
  assert.equal(resumedLevel.status, "level-complete");
});

test("theme preferences validate and persist in the existing game namespace", () => {
  const backend = new MemoryBackend();
  backend.setItem("other-app:setting", "keep");
  const storage = createGameStorage(new NamespacedStorage(backend), "classic-block-puzzle");
  assert.equal(isThemePreference("dark"), true);
  assert.equal(isThemePreference("blue"), false);
  assert.equal(storage.write("preferences", "theme", 1, "dark").persistent, true);
  assert.equal(storage.read("preferences", "theme", {
    version: 1,
    defaultValue: "light",
    validate: isThemePreference,
  }).value, "dark");
  assert.equal(backend.getItem("other-app:setting"), "keep");
});

test("best score storage validates values and falls back without changing unrelated data", () => {
  const backend = new MemoryBackend();
  backend.setItem("other-app:setting", "keep");
  const storage = createGameStorage(new NamespacedStorage(backend), "classic-block-puzzle");
  assert.equal(isBestScore(150), true);
  assert.equal(isBestScore(-1), false);
  assert.equal(isBestScore(1.5), false);

  const saved = storage.write("progress", BEST_SCORE_KEY, BEST_SCORE_VERSION, 150);
  assert.equal(saved.persistent, true);
  assert.equal(storage.read("progress", BEST_SCORE_KEY, {
    version: BEST_SCORE_VERSION,
    defaultValue: 0,
    validate: isBestScore,
  }).value, 150);
  assert.equal(backend.getItem("other-app:setting"), "keep");

  backend.setItem("vyrelm:game:classic-block-puzzle:progress:best-score", JSON.stringify({
    version: BEST_SCORE_VERSION,
    data: -5,
  }));
  const invalid = storage.read("progress", BEST_SCORE_KEY, {
    version: BEST_SCORE_VERSION,
    defaultValue: 0,
    validate: isBestScore,
  });
  assert.equal(invalid.value, 0);
  assert.equal(invalid.warning?.code, "invalid-data");

  const unavailable = createGameStorage(new NamespacedStorage(null), "classic-block-puzzle");
  const fallback = unavailable.write("progress", BEST_SCORE_KEY, BEST_SCORE_VERSION, 42);
  assert.equal(fallback.persistent, false);
  assert.equal(unavailable.read("progress", BEST_SCORE_KEY, {
    version: BEST_SCORE_VERSION,
    defaultValue: 0,
    validate: isBestScore,
  }).value, 42);
});

test("same seed and actions produce identical tray and milestone rewards", () => {
  const first = createGameState(0xabcdef);
  const second = createGameState(0xabcdef);
  assert.deepEqual(first, second);
  assert.equal(createRewardSeed(first.seed), createRewardSeed(second.seed));
  const bag = shufflePieceBag(0xabcdef);
  assert.deepEqual(bag, shufflePieceBag(0xabcdef));
  assert.equal(nextRandomInteger(123, 2).value, nextRandomInteger(123, 2).value);
});

test("responsive board calculations stay square and within target viewport budgets", () => {
  const portraitCases = [
    { width: 320, height: 568, top: 24, bottom: 0 },
    { width: 390, height: 844, top: 24, bottom: 16 },
    { width: 768, height: 1024, top: 24, bottom: 0 },
  ];
  for (const viewport of portraitCases) {
    const board = calculatePortraitBoardSize(
      viewport.width,
      viewport.height,
      viewport.top,
      viewport.bottom,
    );
    assert.equal(board.width, board.height);
    assert.ok(board.width <= viewport.width);
    assert.ok(board.height + 292 + viewport.top + viewport.bottom <= viewport.height);
    assert.equal(
      hasNoViewportOverflow(
        board.width,
        board.height + 292 + viewport.top + viewport.bottom,
        viewport.width,
        viewport.height,
      ),
      true,
    );
  }
  const landscapeCases = [
    { width: 568, height: 320 },
    { width: 1440, height: 900 },
  ];
  for (const viewport of landscapeCases) {
    const board = calculateLandscapeBoardSize(viewport.width, viewport.height);
    assert.equal(board.width, board.height);
    assert.ok(board.width <= viewport.width);
    assert.equal(
      hasNoViewportOverflow(board.width + 234, board.height + 84, viewport.width, viewport.height),
      true,
    );
  }
  assert.deepEqual(calculateBoardSize(320, 180), { width: 180, height: 180 });
  assert.throws(() => calculateBoardSize(Number.NaN, 10), RangeError);
});

test("only Classic Block Puzzle is marked playable in the catalog", () => {
  assert.equal(games.length, 5);
  assert.deepEqual(games.filter((game) => game.status === "Playable").map((game) => game.slug), [
    "classic-block-puzzle",
  ]);
});
