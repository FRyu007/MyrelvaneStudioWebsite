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
  createEmptyBoard,
  createGameState,
  findCompletedLines,
  hasAnyLegalPlacement,
  isBestScore,
  isGameOver,
  placePiece,
  pauseGame,
  resumeGame,
  startGame,
} from "../../src/vyrelm/games/classic-block-puzzle/engine.ts";
import {
  getPieceOrientation,
  getPieceTemplate,
  getUniquePieceOrientations,
  PIECE_TEMPLATES,
  type PieceSizeBand,
  rotateCellsClockwise,
  type PieceTemplateId,
} from "../../src/vyrelm/games/classic-block-puzzle/pieces.ts";
import {
  GENERATOR_VERSION,
  nextMulberry32,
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

function stateWithPiece(
  templateId: PieceTemplateId,
  board = createEmptyBoard(),
  rotation = 0,
): ReturnType<typeof startGame> {
  const initial = createGameState(0x1234);
  return startGame({
    ...initial,
    board: new Uint8Array(board),
    tray: initial.tray.map((piece, index) =>
      index === 0 ? { ...piece, templateId, rotation } : piece),
  });
}

function findOpenOrigin(
  board: Uint8Array,
  templateId: PieceTemplateId,
  rotation: number,
): { x: number; y: number } {
  const orientation = getPieceOrientation(templateId, rotation);
  for (let y = 0; y <= BOARD_SIZE - orientation.height; y += 1) {
    for (let x = 0; x <= BOARD_SIZE - orientation.width; x += 1) {
      if (canPlaceCells(board, orientation.cells, { x, y })) return { x, y };
    }
  }
  throw new Error(`No placement found for ${templateId}.`);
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

test("clockwise rotation normalizes coordinates and returns after four turns", () => {
  const horizontal = getPieceTemplate("i").cells;
  const vertical = getPieceOrientation("i", 1);
  assert.equal(vertical.width, 1);
  assert.equal(vertical.height, 4);
  assert.deepEqual(vertical.cells, [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
    { x: 0, y: 3 },
  ]);
  assert.deepEqual(getPieceOrientation("i", 4).cells, horizontal);
  assert.deepEqual(getPieceOrientation("i", -1).cells, getPieceOrientation("i", 3).cells);
  assert.deepEqual(rotateCellsClockwise(vertical.cells), horizontal);
});

test("symmetric templates expose only unique legal orientations", () => {
  assert.equal(getUniquePieceOrientations("dot").length, 1);
  assert.equal(getUniquePieceOrientations("o").length, 1);
  assert.equal(getUniquePieceOrientations("i").length, 2);
  assert.equal(getUniquePieceOrientations("t").length, 4);
});

test("the compact board enforces 10 by 10 bounds and complete placement", () => {
  const board = createEmptyBoard();
  assert.equal(board.length, BOARD_CELL_COUNT);
  assert.equal(BOARD_SIZE, 10);
  const domino = getPieceOrientation("domino", 0).cells;
  assert.equal(canPlaceCells(board, domino, { x: 8, y: 0 }), true);
  assert.equal(canPlaceCells(board, domino, { x: 9, y: 0 }), false);
  assert.equal(canPlaceCells(board, domino, { x: 0, y: -1 }), false);
  assert.equal(canPlaceCells(board, domino, { x: 0.5, y: 0 }), false);
});

test("overlap rejection leaves the entire state and board unchanged", () => {
  const board = createEmptyBoard();
  board[1] = 1;
  const state = stateWithPiece("domino", board);
  const before = new Uint8Array(state.board);
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, false);
  if (result.accepted) return;
  assert.equal(result.reason, "occupied");
  assert.strictEqual(result.state, state);
  assert.deepEqual(state.board, before);
  assert.equal(state.score, 0);
  assert.equal(state.tray[0]!.consumed, false);
});

test("a completed row is found after the full piece is placed and cleared together", () => {
  const board = createEmptyBoard();
  for (let x = 0; x < 6; x += 1) board[x] = 1;
  const state = stateWithPiece("i", board);
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 6, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.lines, { rows: [0], columns: [] });
  assert.equal(result.clearedCellCount, 10);
  assert.equal(result.placementScore, 14);
  assert.equal(result.state.score, 14);
  assert.deepEqual(Array.from(result.state.board.slice(0, 10)), Array(10).fill(0));
});

test("a rotated piece can complete and clear a column", () => {
  const board = createEmptyBoard();
  for (let y = 0; y < 6; y += 1) board[y * BOARD_SIZE] = 1;
  const state = stateWithPiece("i", board, 1);
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 6 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.lines, { rows: [], columns: [0] });
  assert.equal(result.clearedCellCount, 10);
  assert.equal(result.placementScore, 14);
  assert.equal(result.state.board.filter((cell) => cell === 1).length, 0);
});

test("row-column intersections clear once while both lines count for score", () => {
  const board = createEmptyBoard();
  for (let x = 1; x < BOARD_SIZE; x += 1) board[x] = 1;
  for (let y = 1; y < BOARD_SIZE; y += 1) board[y * BOARD_SIZE] = 1;
  const state = stateWithPiece("dot", board);
  const result = placePiece(state, state.tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.lines, { rows: [0], columns: [0] });
  assert.equal(result.clearedCellCount, 19);
  assert.equal(result.placementScore, 31);
  assert.equal(result.state.score, 31);
  assert.equal(result.state.board.filter((cell) => cell === 1).length, 0);
});

test("line-clear bonuses use the specified formula with no extra multipliers", () => {
  assert.deepEqual(
    [1, 2, 3, 4].map((lines) => calculatePlacementScore(1, lines) - 1),
    [10, 30, 60, 100],
  );
  assert.equal(calculatePlacementScore(4, 0), 4);
});

test("line detection uses one post-placement board and simultaneous clearing", () => {
  const board = createEmptyBoard();
  for (let x = 0; x < BOARD_SIZE; x += 1) board[x] = 1;
  for (let y = 0; y < BOARD_SIZE; y += 1) board[y * BOARD_SIZE + 1] = 1;
  const lines = findCompletedLines(board);
  const cleared = clearCompletedLines(board, lines);

  assert.deepEqual(lines, { rows: [0], columns: [1] });
  assert.equal(cleared.clearedCellCount, 19);
  assert.equal(board[1], 1);
  assert.equal(cleared.board[1], 0);
});

test("seeded random steps and 14-piece shuffle bags are deterministic and unique", () => {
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

test("tray contents stay fixed until all three pieces are consumed, then refill", () => {
  let state = startGame(createGameState(9876));
  const firstTray = state.tray.map((piece) => piece.instanceId);

  for (let slot = 0; slot < 3; slot += 1) {
    const piece = state.tray[slot]!;
    const origin = findOpenOrigin(state.board, piece.templateId, piece.rotation);
    const result = placePiece(state, piece.instanceId, origin);
    assert.equal(result.accepted, true);
    if (!result.accepted) return;
    state = result.state;
    if (slot < 2) {
      assert.equal(result.trayRefilled, false);
      assert.deepEqual(state.tray.map((entry) => entry.instanceId), firstTray);
    } else {
      assert.equal(result.trayRefilled, true);
      assert.ok(state.tray.every((entry) => !firstTray.includes(entry.instanceId)));
    }
  }
});

test("identical seeds and action sequences produce identical piece draws and states", () => {
  function drawSequence(seed: number): { ids: string[]; state: ReturnType<typeof createGameState> } {
    let state = createGameState(seed);
    const ids: string[] = [];
    while (ids.length < 18) {
      const piece = state.tray.find((entry) => !entry.consumed);
      assert.ok(piece);
      if (!piece) break;
      ids.push(piece.templateId);
      const origin = findOpenOrigin(state.board, piece.templateId, piece.rotation);
      const result = placePiece(startGame(state), piece.instanceId, origin);
      assert.equal(result.accepted, true);
      if (!result.accepted) break;
      state = {
        ...result.state,
        board: createEmptyBoard(),
        status: "ready",
      };
    }
    return { ids, state };
  }

  const first = drawSequence(0xabcdef);
  const second = drawSequence(0xabcdef);
  assert.deepEqual(first.ids, second.ids);
  assert.equal(new Set(first.ids.slice(0, 14)).size, 14);
  assert.deepEqual(first.state.tray, second.state.tray);
  assert.equal(first.state.randomState, second.state.randomState);
  assert.equal(first.state.bagIndex, second.state.bagIndex);
});

test("game-over checks every unused piece instead of stopping at the first blocked piece", () => {
  const board = new Uint8Array(BOARD_CELL_COUNT).fill(1);
  board[BOARD_CELL_COUNT - 1] = 0;
  const pieces = [
    { instanceId: 1, templateId: "domino", rotation: 0, consumed: false },
    { instanceId: 2, templateId: "dot", rotation: 0, consumed: false },
  ] as const;

  assert.equal(hasAnyLegalPlacement(board, pieces), true);
  assert.equal(isGameOver(board, pieces), false);
  assert.equal(isGameOver(board, [pieces[0]]), true);
});

test("a successful placement ends the game only when no remaining piece can fit", () => {
  const board = new Uint8Array(BOARD_CELL_COUNT).fill(1);
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    board[row * BOARD_SIZE + row] = 0;
    board[row * BOARD_SIZE + ((row + 5) % BOARD_SIZE)] = 0;
  }
  const state = stateWithPiece("dot", board);
  const tray = state.tray.map((piece, index) => ({
    ...piece,
    templateId: (["dot", "domino", "tri-line"] as const)[index]!,
  }));
  const result = placePiece({ ...state, tray }, tray[0]!.instanceId, { x: 0, y: 0 });

  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.deepEqual(result.lines, { rows: [], columns: [] });
  assert.equal(result.state.status, "completed");
});

test("pause and resume preserve board, tray, score, seed, and bag state", () => {
  const playing = startGame(createGameState(4321));
  const paused = pauseGame(playing);
  const resumed = resumeGame(paused);

  assert.equal(paused.status, "paused");
  assert.equal(resumed.status, "playing");
  assert.deepEqual(resumed.board, playing.board);
  assert.deepEqual(resumed.tray, playing.tray);
  assert.equal(resumed.score, playing.score);
  assert.equal(resumed.seed, playing.seed);
  assert.equal(resumed.randomState, playing.randomState);
  assert.deepEqual(resumed.bag, playing.bag);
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

test("only Classic Block Puzzle is marked playable in the catalog", () => {
  assert.equal(games.length, 5);
  assert.deepEqual(games.filter((game) => game.status === "Playable").map((game) => game.slug), [
    "classic-block-puzzle",
  ]);
});
