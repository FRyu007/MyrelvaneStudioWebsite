import { GameRuntimeError } from "../../runtime/errors.ts";
import type { GameContext, GameModule } from "../../runtime/game-contract.ts";
import {
  BEST_SCORE_KEY,
  BEST_SCORE_VERSION,
  BOARD_SIZE,
  canPlaceCells,
  createGameState,
  isBestScore,
  placePiece,
  pauseGame,
  resumeGame,
  rotatePiece,
  startGame,
  type BoardOrigin,
  type GameState,
  type PieceInstance,
} from "./engine.ts";
import { getPieceOrientation, getPieceTemplate } from "./pieces.ts";
import { createRunSeed } from "./random.ts";
import { boardOriginFromPointer, drawBoard } from "./renderer.ts";
import { createGameView, renderGameView, type GameView } from "./view.ts";

interface PendingPointer {
  readonly pointerId: number;
  readonly button: HTMLButtonElement;
  readonly startX: number;
  readonly startY: number;
  dragging: boolean;
}

let gameContext: GameContext | null = null;
let gameState: GameState | null = null;
let gameView: GameView | null = null;
let selectedId: number | null = null;
let previewOrigin: BoardOrigin | null = null;
let newBestThisRun = false;
let pendingPointer: PendingPointer | null = null;
let suppressedClickButton: HTMLButtonElement | null = null;
let disposed = false;

function isTextEntry(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable);
}

function currentState(): GameState {
  if (!gameState) throw new Error("Classic Block Puzzle has not been initialized.");
  return gameState;
}

function currentView(): GameView {
  if (!gameView) throw new Error("Classic Block Puzzle UI has not been initialized.");
  return gameView;
}

function selectedPiece(): PieceInstance | null {
  if (selectedId === null) return null;
  return currentState().tray.find((piece) => piece.instanceId === selectedId && !piece.consumed) ?? null;
}

function centerOrigin(piece: PieceInstance): BoardOrigin {
  const orientation = getPieceOrientation(piece.templateId, piece.rotation);
  return {
    x: Math.floor((BOARD_SIZE - orientation.width) / 2),
    y: Math.floor((BOARD_SIZE - orientation.height) / 2),
  };
}

function placementFailureText(state: GameState, piece: PieceInstance, origin: BoardOrigin): string {
  const orientation = getPieceOrientation(piece.templateId, piece.rotation);
  if (orientation.cells.some(({ x, y }) =>
    origin.x + x < 0 || origin.x + x >= BOARD_SIZE ||
    origin.y + y < 0 || origin.y + y >= BOARD_SIZE)) {
    return "Invalid placement: part of the piece would be outside the board.";
  }
  if (!canPlaceCells(state.board, orientation.cells, origin)) {
    return "Invalid placement: the piece overlaps an occupied cell.";
  }
  return "Valid placement.";
}

function setSelection(instanceId: number): void {
  const state = currentState();
  if (state.status !== "playing") return;
  const piece = state.tray.find((candidate) => candidate.instanceId === instanceId && !candidate.consumed);
  if (!piece) return;
  selectedId = instanceId;
  previewOrigin = centerOrigin(piece);
  render();
  gameContext?.canvas?.focus();
  announce(`Selected ${getPieceTemplate(piece.templateId).name}. Rotate or choose a board position.`);
}

function cancelSelection(): void {
  if (selectedId === null) return;
  selectedId = null;
  previewOrigin = null;
  render();
  announce("Piece selection canceled.");
}

function rotateSelected(): void {
  const state = currentState();
  if (selectedId === null || state.status !== "playing") return;
  const piece = selectedPiece();
  if (!piece) return;
  gameState = rotatePiece(state, selectedId);
  const rotated = selectedPiece();
  if (rotated) previewOrigin = centerOrigin(rotated);
  render();
  gameContext?.canvas?.focus();
  announce(`Rotated ${getPieceTemplate(piece.templateId).name} clockwise.`);
}

function attemptPlacement(origin: BoardOrigin): void {
  const state = currentState();
  if (selectedId === null || state.status !== "playing") return;
  const result = placePiece(state, selectedId, origin);
  if (!result.accepted) {
    const messages = {
      "game-not-playing": "Start or resume the game before placing pieces.",
      "piece-unavailable": "That piece is no longer available.",
      "invalid-origin": "Choose a whole-cell position on the board.",
      "out-of-bounds": "Part of that piece would be outside the board.",
      occupied: "That piece overlaps an occupied cell.",
    } as const;
    announce(messages[result.reason]);
    render();
    return;
  }

  const placed = selectedPiece();
  const placedName = placed ? getPieceTemplate(placed.templateId).name : "Piece";
  gameState = result.state;
  selectedId = null;
  previewOrigin = null;
  const context = gameContext;
  if (!context) return;
  context.container.dataset.hasProgress = String(result.state.hasProgress);

  let saveWarning: string | undefined;
  if (result.becameBest) {
    newBestThisRun = true;
    const saved = context.storage.write(
      "progress",
      BEST_SCORE_KEY,
      BEST_SCORE_VERSION,
      result.state.bestScore,
    );
    saveWarning = saved.warning?.message;
  }

  render();
  const clearedLineCount = result.lines.rows.length + result.lines.columns.length;
  const clearMessage = clearedLineCount > 0
    ? ` Cleared ${clearedLineCount} ${clearedLineCount === 1 ? "line" : "lines"}.`
    : "";
  const refillMessage = result.trayRefilled ? " New pieces dealt." : "";
  const bestMessage = result.becameBest ? " New best score." : "";
  const warningMessage = saveWarning ? ` ${saveWarning}` : "";
  if (result.state.status === "completed") {
    announce(`No available pieces fit. Final score: ${result.state.score}.${bestMessage}${warningMessage}`);
    context.lifecycle.complete();
  } else {
    announce(
      `Placed ${placedName}.${clearMessage} +${result.placementScore} points. Score ${result.state.score}.${refillMessage}${bestMessage}${warningMessage}`,
    );
  }
}

function updatePreview(origin: BoardOrigin): void {
  if (currentState().status !== "playing" || selectedId === null) return;
  previewOrigin = origin;
  render();
}

function onClick(event: Event): void {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const pieceButton = target.closest<HTMLButtonElement>("[data-piece-instance]");
  if (pieceButton) {
    if (pieceButton === suppressedClickButton) {
      suppressedClickButton = null;
      return;
    }
    const id = Number(pieceButton.dataset.pieceInstance);
    if (Number.isSafeInteger(id)) setSelection(id);
    return;
  }

  const actionButton = target.closest<HTMLButtonElement>("[data-game-action]");
  if (actionButton?.dataset.gameAction === "rotate") {
    rotateSelected();
    return;
  }

  const canvas = gameContext?.canvas;
  if (target === canvas && canvas) {
    const origin = boardOriginFromPointer(canvas, (event as MouseEvent).clientX, (event as MouseEvent).clientY);
    if (origin) attemptPlacement(origin);
  }
}

function onPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0 || currentState().status !== "playing") return;
  const target = event.target instanceof Element ? event.target : null;
  const button = target?.closest<HTMLButtonElement>("[data-piece-instance]");
  if (!button || button.disabled) return;
  const instanceId = Number(button.dataset.pieceInstance);
  if (!Number.isSafeInteger(instanceId)) return;
  setSelection(instanceId);
  pendingPointer = {
    pointerId: event.pointerId,
    button,
    startX: event.clientX,
    startY: event.clientY,
    dragging: false,
  };
}

function onPointerMove(event: PointerEvent): void {
  const pending = pendingPointer;
  const canvas = gameContext?.canvas;
  if (pending?.pointerId === event.pointerId) {
    const deltaX = event.clientX - pending.startX;
    const deltaY = event.clientY - pending.startY;
    if (!pending.dragging && Math.hypot(deltaX, deltaY) >= 6) {
      pending.dragging = true;
      gameContext?.container.classList.add("is-dragging");
      pending.button.setPointerCapture(event.pointerId);
    }
    if (pending.dragging && canvas) {
      const origin = boardOriginFromPointer(canvas, event.clientX, event.clientY);
      if (origin) updatePreview(origin);
    }
  } else if (canvas && event.target === canvas && event.pointerType !== "touch") {
    const origin = boardOriginFromPointer(canvas, event.clientX, event.clientY);
    if (origin) updatePreview(origin);
  }
}

function onPointerUp(event: PointerEvent): void {
  const pending = pendingPointer;
  if (pending?.pointerId !== event.pointerId) return;
  pendingPointer = null;
  gameContext?.container.classList.remove("is-dragging");
  if (pending.dragging && gameContext?.canvas) {
    suppressedClickButton = pending.button;
    globalThis.setTimeout(() => {
      if (suppressedClickButton === pending.button) suppressedClickButton = null;
    }, 0);
    const origin = boardOriginFromPointer(gameContext.canvas, event.clientX, event.clientY);
    if (origin) attemptPlacement(origin);
  }
  if (pending.button.hasPointerCapture(event.pointerId)) {
    pending.button.releasePointerCapture(event.pointerId);
  }
}

function onPointerCancel(event: PointerEvent): void {
  const pending = pendingPointer;
  if (pending?.pointerId !== event.pointerId) return;
  if (pending.button.hasPointerCapture(event.pointerId)) {
    pending.button.releasePointerCapture(event.pointerId);
  }
  pendingPointer = null;
  suppressedClickButton = null;
  gameContext?.container.classList.remove("is-dragging");
  announce("Drag canceled. The selected piece is still available.");
}

function onKeyDown(event: KeyboardEvent): void {
  if (isTextEntry(event.target)) return;
  const canvas = gameContext?.canvas;
  if (event.key === "Escape") {
    if (selectedId !== null) {
      event.preventDefault();
      cancelSelection();
    }
    return;
  }
  if (event.key.toLowerCase() === "r" && selectedId !== null) {
    event.preventDefault();
    rotateSelected();
    return;
  }
  if (/^[1-3]$/.test(event.key) && event.target === canvas) {
    const piece = currentState().tray[Number(event.key) - 1];
    if (piece && !piece.consumed) {
      event.preventDefault();
      setSelection(piece.instanceId);
    }
    return;
  }
  if (event.target !== canvas || selectedId === null) return;

  const piece = selectedPiece();
  if (!piece) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    if (previewOrigin) attemptPlacement(previewOrigin);
    return;
  }

  const orientation = getPieceOrientation(piece.templateId, piece.rotation);
  const origin = previewOrigin ?? centerOrigin(piece);
  let { x, y } = origin;
  if (event.key === "ArrowLeft") x -= 1;
  else if (event.key === "ArrowRight") x += 1;
  else if (event.key === "ArrowUp") y -= 1;
  else if (event.key === "ArrowDown") y += 1;
  else return;
  event.preventDefault();
  previewOrigin = {
    x: Math.max(-orientation.width + 1, Math.min(BOARD_SIZE - 1, x)),
    y: Math.max(-orientation.height + 1, Math.min(BOARD_SIZE - 1, y)),
  };
  render();
}

function render(): void {
  if (disposed || !gameState || !gameView) return;
  const state = gameState;
  const view = gameView;
  const piece = selectedPiece();
  renderGameView(view, state, selectedId, newBestThisRun);
  const canvas = gameContext?.canvas;
  if (!canvas) return;
  const validity = drawBoard(canvas, state, piece, previewOrigin);
  view.preview.textContent = !piece || !previewOrigin
    ? "Select a piece to begin."
    : placementFailureText(state, piece, previewOrigin);
  if (validity === null && piece && previewOrigin) {
    view.preview.textContent = "The board preview is unavailable.";
  }
}

function announce(message: string): void {
  if (gameView) gameView.status.textContent = message;
}

function clearSessionReferences(): void {
  disposed = true;
  pendingPointer = null;
  suppressedClickButton = null;
  selectedId = null;
  previewOrigin = null;
  gameContext = null;
  gameState = null;
  gameView = null;
}

const classicBlockPuzzle: GameModule = {
  initialize(context: GameContext): void {
    disposed = false;
    if (context.signal.aborted) {
      throw new GameRuntimeError("disposed", "The game was closed before it could initialize.");
    }

    const canvas = context.canvas;
    if (!canvas) {
      throw new GameRuntimeError("unsupported-capability", "The game board is unavailable.");
    }
    if (!canvas.getContext("2d")) {
      throw new GameRuntimeError("unsupported-capability", "This browser cannot draw the game board.");
    }

    gameContext = context;
    gameView = createGameView(context.container, canvas);
    selectedId = null;
    previewOrigin = null;
    newBestThisRun = false;
    pendingPointer = null;
    suppressedClickButton = null;

    const storage = context.storage.read("progress", BEST_SCORE_KEY, {
      version: BEST_SCORE_VERSION,
      defaultValue: 0,
      validate: isBestScore,
    });
    gameState = createGameState(createRunSeed(), storage.value);
    context.container.dataset.hasProgress = "false";
    context.container.dataset.reducedMotion = String(context.settings.value.reducedMotion);

    context.resources.listen(context.container, "click", onClick);
    context.resources.listen(context.container, "pointerdown", (event) => {
      if (event instanceof PointerEvent) onPointerDown(event);
    });
    context.resources.listen(context.container, "pointermove", (event) => {
      if (event instanceof PointerEvent) onPointerMove(event);
    });
    context.resources.listen(context.container.ownerDocument, "pointerup", (event) => {
      if (event instanceof PointerEvent) onPointerUp(event);
    });
    context.resources.listen(context.container.ownerDocument, "pointercancel", (event) => {
      if (event instanceof PointerEvent) onPointerCancel(event);
    });
    context.resources.listen(context.container, "keydown", (event) => {
      if (event instanceof KeyboardEvent) onKeyDown(event);
    });

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        if (gameContext?.canvas && gameState) {
          drawBoard(gameContext.canvas, gameState, selectedPiece(), previewOrigin);
        }
      });
      observer.observe(canvas);
      context.resources.defer(() => observer.disconnect());
    } else {
      context.resources.listen(globalThis.window, "resize", () => {
        if (gameContext?.canvas && gameState) {
          drawBoard(gameContext.canvas, gameState, selectedPiece(), previewOrigin);
        }
      });
    }

    const unsubscribeSettings = context.settings.subscribe((settings) => {
      context.container.dataset.reducedMotion = String(settings.reducedMotion);
    });
    context.resources.defer(unsubscribeSettings);
    context.resources.defer(clearSessionReferences);

    render();
    if (storage.warning) {
      announce(`${storage.warning.message} Your best score starts at ${storage.value}.`);
    } else {
      announce("Place pieces to complete rows or columns.");
    }
  },

  start(): void {
    gameState = startGame(currentState());
    selectedId = null;
    previewOrigin = null;
    render();
    announce("Game started. Select a piece and place it on the board.");
  },

  pause(): void {
    gameState = pauseGame(currentState());
    render();
    announce("Game paused. Your board and pieces are saved for this session.");
    currentView().resumeButton.focus();
  },

  resume(): void {
    gameState = resumeGame(currentState());
    render();
    announce("Game resumed.");
    currentView().canvas.focus();
  },

  complete(): void {
    const state = currentState();
    if (state.status === "completed") return;
    gameState = { ...state, status: "completed" };
    selectedId = null;
    previewOrigin = null;
    render();
  },

  dispose(): void {
    clearSessionReferences();
  },
};

export default classicBlockPuzzle;
