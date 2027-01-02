import { GameRuntimeError } from "../../runtime/errors.ts";
import type { GameContext, GameModule } from "../../runtime/game-contract.ts";
import {
  BEST_SCORE_KEY,
  BEST_SCORE_VERSION,
  BOARD_SIZE,
  canPlaceCells,
  continueAfterLevel,
  createGameState,
  endRun,
  erasePiece,
  getEraseCandidates,
  isBestScore,
  isThemePreference,
  placePiece,
  pauseGame,
  resumeGame,
  reversePiece,
  rotatePiece,
  startGame,
  THEME_KEY,
  THEME_VERSION,
  type AbilityFailure,
  type AbilityResult,
  type BoardOrigin,
  type GameState,
  type PieceInstance,
} from "./engine.ts";
import { getPieceBounds, getPieceTemplate } from "./pieces.ts";
import { createRunSeed } from "./random.ts";
import { boardCellFromPointer, boardOriginFromPointer, drawBoard } from "./renderer.ts";
import { createGameView, renderGameView, type GameTheme, type GameView } from "./view.ts";
import { availableTrayPiece, isEditableKeyboardTarget, trayShortcutSlot } from "./keyboard.ts";
import { PuzzleMusicPlayer } from "./music.ts";

interface PendingPointer {
  readonly pointerId: number;
  readonly button: HTMLButtonElement;
  readonly startX: number;
  readonly startY: number;
  dragging: boolean;
}

type SoundEffect =
  | "place"
  | "invalid"
  | "clear"
  | "objective-progress"
  | "objective-complete"
  | "rotate"
  | "reverse"
  | "erase"
  | "tray"
  | "level"
  | "reward"
  | "pause"
  | "resume"
  | "game-over";

const SOUND_NOTES: Readonly<Record<SoundEffect, { frequency: number; duration: number; wave: OscillatorType }>> = {
  place: { frequency: 480, duration: 0.075, wave: "triangle" },
  invalid: { frequency: 175, duration: 0.09, wave: "sine" },
  clear: { frequency: 720, duration: 0.12, wave: "sine" },
  "objective-progress": { frequency: 610, duration: 0.1, wave: "triangle" },
  "objective-complete": { frequency: 880, duration: 0.16, wave: "sine" },
  rotate: { frequency: 580, duration: 0.075, wave: "triangle" },
  reverse: { frequency: 390, duration: 0.075, wave: "triangle" },
  erase: { frequency: 265, duration: 0.12, wave: "sine" },
  tray: { frequency: 650, duration: 0.11, wave: "triangle" },
  level: { frequency: 820, duration: 0.15, wave: "sine" },
  reward: { frequency: 960, duration: 0.13, wave: "triangle" },
  pause: { frequency: 330, duration: 0.08, wave: "sine" },
  resume: { frequency: 540, duration: 0.08, wave: "triangle" },
  "game-over": { frequency: 190, duration: 0.2, wave: "sine" },
};

let gameContext: GameContext | null = null;
let gameState: GameState | null = null;
let gameView: GameView | null = null;
let musicPlayer: PuzzleMusicPlayer | null = null;
let selectedId: number | null = null;
let previewOrigin: BoardOrigin | null = null;
let newBestThisRun = false;
let pendingPointer: PendingPointer | null = null;
let suppressedClickButton: HTMLButtonElement | null = null;
let disposed = false;
let currentTheme: GameTheme = "light";
let soundEnabled = true;
let eraseMode = false;
let highlightedPlacementId: number | null = null;
let pendingEraseId: number | null = null;
let audioFailureAnnounced = false;
let musicFailureAnnounced = false;
const activeOscillators = new Set<OscillatorNode>();

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return isEditableKeyboardTarget({
    tagName: target.tagName,
    isContentEditable: target instanceof HTMLElement && target.isContentEditable,
    closest: (selector) => target.closest(selector),
  });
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
  const { width, height } = getPieceBounds(piece.cells);
  return {
    x: Math.floor((BOARD_SIZE - width) / 2),
    y: Math.floor((BOARD_SIZE - height) / 2),
  };
}

function placementFailureText(state: GameState, piece: PieceInstance, origin: BoardOrigin): string {
  if (piece.cells.some(({ x, y }) =>
    origin.x + x < 0 || origin.x + x >= BOARD_SIZE ||
    origin.y + y < 0 || origin.y + y >= BOARD_SIZE)) {
    return "Invalid placement: part of the piece would be outside the board.";
  }
  if (!canPlaceCells(state.board, piece.cells, origin)) {
    return "Invalid placement: the piece overlaps an occupied cell.";
  }
  return "Valid placement.";
}

function setSelection(instanceId: number): void {
  if (disposed || !gameState || gameContext?.signal.aborted) return;
  const state = currentState();
  if (state.status !== "playing" && state.status !== "recovery") return;
  const piece = state.tray.find((candidate) => candidate.instanceId === instanceId && !candidate.consumed);
  if (!piece) return;
  eraseMode = false;
  selectedId = instanceId;
  previewOrigin = centerOrigin(piece);
  render();
  gameContext?.canvas?.focus();
  announce(`Selected ${getPieceTemplate(piece.templateId).name}. Use an ability charge or choose a board position.`);
}

function startMusicFromGesture(event: Event, active = true): void {
  const player = musicPlayer;
  if (!player) return;
  void player.startFromGesture(event, active).then((result) => {
    if (!result || result.state === "ready" || disposed ||
        !gameContext?.settings.value.musicEnabled || musicFailureAnnounced) return;
    musicFailureAnnounced = true;
    announce(`${result.issue.message} Background music is unavailable; gameplay continues normally.`);
  }).catch(() => {
    if (disposed || musicFailureAnnounced) return;
    musicFailureAnnounced = true;
    announce("Background music is unavailable; gameplay continues normally.");
  });
}

function isGameMusicActive(state: GameState | null): boolean {
  return state !== null && state.status !== "ready" &&
    state.status !== "paused" && state.status !== "completed";
}

function cancelSelection(): void {
  if (selectedId === null) return;
  selectedId = null;
  previewOrigin = null;
  render();
  announce("Piece selection canceled.");
}

function playEffects(event: Event, ...effects: readonly SoundEffect[]): void {
  const context = gameContext;
  if (!context || !soundEnabled || !context.settings.value.effectsEnabled || effects.length === 0) return;

  void context.audio.enableFromUserGesture(event).then((result) => {
    if (disposed || result.state !== "ready" || !context.audio.available) {
      if (!audioFailureAnnounced) {
        audioFailureAnnounced = true;
        announce(result.state === "ready" ? "Sound is unavailable. Gameplay continues normally." : `${result.issue.message} Gameplay continues normally.`);
      }
      return;
    }

    const audioContext = context.audio.context;
    if (!audioContext || context.signal.aborted) return;
    for (const effect of effects) {
      const tone = SOUND_NOTES[effect];
      try {
        const oscillator = audioContext.createOscillator();
        const envelope = audioContext.createGain();
        const start = audioContext.currentTime;
        oscillator.type = tone.wave;
        oscillator.frequency.setValueAtTime(tone.frequency, start);
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.exponentialRampToValueAtTime(0.08, start + 0.012);
        envelope.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);
        oscillator.connect(envelope);
        context.audio.connect(envelope, "effects");
        activeOscillators.add(oscillator);
        oscillator.onended = () => {
          activeOscillators.delete(oscillator);
          oscillator.disconnect();
          envelope.disconnect();
        };
        oscillator.start(start);
        oscillator.stop(start + tone.duration + 0.01);
      } catch {
        if (!audioFailureAnnounced) {
          audioFailureAnnounced = true;
          announce("Sound is unavailable. Gameplay continues normally.");
        }
      }
    }
  }).catch(() => {
    if (!audioFailureAnnounced) {
      audioFailureAnnounced = true;
      announce("Sound is unavailable. Gameplay continues normally.");
    }
  });
}

function updateLifecycleForGameOver(state: GameState): void {
  if (state.status === "completed") gameContext?.lifecycle.complete();
}

function applyAbilityResult(
  result: AbilityResult,
  event: Event,
  effect: SoundEffect,
  successMessage: string,
): void {
  if (!result.accepted) {
    const failures: Record<AbilityFailure, string> = {
      "game-not-active": "Use abilities only during an active run.",
      "piece-unavailable": "Select an unused piece from the current tray.",
      "no-charges": "That ability has no charges.",
      "no-change": "That transformation would not change this piece; no charge was spent.",
      "piece-not-found": "That placed piece no longer has cells on the board.",
    };
    announce(failures[result.reason]);
    render();
    return;
  }
  gameState = result.state;
  render();
  playEffects(event, effect);
  announce(successMessage);
  updateLifecycleForGameOver(result.state);
  if (result.gameOver) playEffects(event, "game-over");
}

function rotateSelected(event: Event): void {
  if (selectedId === null) {
    announce("Select an unused tray piece before using Rotate.");
    return;
  }
  const piece = selectedPiece();
  if (!piece) return;
  applyAbilityResult(
    rotatePiece(currentState(), selectedId),
    event,
    "rotate",
    `Rotated ${getPieceTemplate(piece.templateId).name} clockwise. One Rotate charge used.`,
  );
}

function reverseSelected(event: Event): void {
  if (selectedId === null) {
    announce("Select an unused tray piece before using Reverse.");
    return;
  }
  const piece = selectedPiece();
  if (!piece) return;
  applyAbilityResult(
    reversePiece(currentState(), selectedId),
    event,
    "reverse",
    `Mirrored ${getPieceTemplate(piece.templateId).name} horizontally. One Reverse charge used.`,
  );
}

function openEraseConfirmation(placementId: number): void {
  const candidate = getEraseCandidates(currentState()).find((piece) => piece.placementId === placementId);
  if (!candidate) {
    announce("That placed piece has no surviving cells to erase.");
    return;
  }
  pendingEraseId = placementId;
  highlightedPlacementId = placementId;
  const view = currentView();
  view.eraseDialogTitle.textContent = `Erase ${getPieceTemplate(candidate.templateId).name}?`;
  view.eraseDialogDescription.textContent =
    `This removes all ${candidate.survivingCellCount} surviving cells from this placement and spends one Erase charge. Score and tray progress are not refunded.`;
  render();
  if (!view.eraseDialog.open) view.eraseDialog.showModal();
  view.eraseCancelButton.focus();
}

function closeEraseConfirmation(): void {
  const view = gameView;
  if (view?.eraseDialog.open) view.eraseDialog.close();
  pendingEraseId = null;
  highlightedPlacementId = null;
  render();
}

function confirmErase(event: Event): void {
  if (pendingEraseId === null) return;
  const candidate = getEraseCandidates(currentState()).find((piece) => piece.placementId === pendingEraseId);
  const result = erasePiece(currentState(), pendingEraseId);
  if (!result.accepted) {
    closeEraseConfirmation();
    const reason = result.reason === "no-charges"
      ? "Erase has no charges."
      : "That placed piece is no longer available to erase.";
    announce(reason);
    return;
  }

  const count = result.changedCellCount ?? 0;
  gameState = result.state;
  pendingEraseId = null;
  highlightedPlacementId = null;
  eraseMode = false;
  selectedId = null;
  previewOrigin = null;
  if (gameView?.eraseDialog.open) gameView.eraseDialog.close();
  render();
  playEffects(event, "erase");
  announce(`Erased ${count} surviving cells from ${candidate ? getPieceTemplate(candidate.templateId).name : "one piece"}. No score or tray pieces were refunded.`);
  updateLifecycleForGameOver(result.state);
  if (result.gameOver) playEffects(event, "game-over");
}

function attemptPlacement(origin: BoardOrigin, event: Event): void {
  const state = currentState();
  if (selectedId === null || state.status !== "playing") return;
  const piece = selectedPiece();
  if (!piece) return;
  const result = placePiece(state, selectedId, origin);
  if (!result.accepted) {
    const messages = {
      "game-not-playing": "Place pieces only while the game is playing.",
      "piece-unavailable": "That piece is no longer available.",
      "invalid-origin": "Choose a whole-cell position on the board.",
      "out-of-bounds": "Part of that piece would be outside the board.",
      occupied: "That piece overlaps an occupied cell.",
    } as const;
    playEffects(event, "invalid");
    announce(messages[result.reason]);
    render();
    return;
  }

  const placedName = getPieceTemplate(piece.templateId).name;
  gameState = result.state;
  selectedId = null;
  previewOrigin = null;
  eraseMode = false;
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
  const trayMessage = result.trayCompleted ? " Tray completed." : "";
  const levelMessage = result.levelCompleted ? ` Level ${state.level} complete.` : "";
  const bestMessage = result.becameBest ? " New best score." : "";
  const warningMessage = saveWarning ? ` ${saveWarning}` : "";
  if (clearedLineCount > 0) playEffects(event, "place", "clear");
  else playEffects(event, "place");
  if (Object.values(result.clearedColors).some((count) => (count ?? 0) > 0)) {
    playEffects(event, "objective-progress");
  }
  if (result.completedObjectiveColors.length > 0) playEffects(event, "objective-complete");
  if (result.trayCompleted) playEffects(event, "tray");
  if (result.levelCompleted) playEffects(event, "level");
  if (result.state.levelReward) playEffects(event, "reward");

  announce(
    `Placed ${placedName}.${clearMessage} +${result.placementScore} points. Score ${result.state.score}.${trayMessage}${levelMessage}${bestMessage}${warningMessage}`,
  );
  updateLifecycleForGameOver(result.state);
  if (result.gameOver) playEffects(event, "game-over");
}

function updatePreview(origin: BoardOrigin): void {
  const status = currentState().status;
  if ((status !== "playing" && status !== "recovery") || selectedId === null || eraseMode) return;
  previewOrigin = origin;
  render();
}

function onClick(event: Event): void {
  if (disposed || !gameState || gameContext?.signal.aborted) return;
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

  const eraseTarget = target.closest<HTMLButtonElement>("[data-erase-placement]");
  if (eraseTarget) {
    const id = Number(eraseTarget.dataset.erasePlacement);
    if (Number.isSafeInteger(id)) openEraseConfirmation(id);
    return;
  }

  const actionButton = target.closest<HTMLButtonElement>("[data-game-action]");
  const action = actionButton?.dataset.gameAction;
  if (action === "start") {
    startMusicFromGesture(event);
    return;
  }
  if (action === "bgm-toggle") {
    const context = gameContext;
    if (!context) return;
    const musicEnabled = !context.settings.value.musicEnabled;
    const result = context.settings.update({ musicEnabled });
    render();
    announce(`Background music ${result.settings.musicEnabled ? "on" : "off"}.${result.warning ? ` ${result.warning.message}` : ""}`);
    if (musicEnabled && isGameMusicActive(gameState)) {
      startMusicFromGesture(event, gameState.status !== "paused");
    }
    return;
  }
  if (action === "rotate") {
    rotateSelected(event);
    return;
  }
  if (action === "reverse") {
    reverseSelected(event);
    return;
  }
  if (action === "erase-mode") {
    eraseMode = !eraseMode;
    selectedId = null;
    previewOrigin = null;
    highlightedPlacementId = null;
    announce(eraseMode ? "Erase mode. Choose a placed piece to preview and confirm its removal." : "Erase selection canceled.");
    render();
    return;
  }
  if (action === "erase-confirm") {
    confirmErase(event);
    return;
  }
  if (action === "erase-cancel") {
    closeEraseConfirmation();
    announce("Erase canceled. No charge was spent.");
    return;
  }
  if (action === "continue") {
    const state = continueAfterLevel(currentState());
    if (state === currentState()) return;
    gameState = state;
    render();
    announce(`Level ${state.level} started. Your board, score, and charges carry forward.`);
    updateLifecycleForGameOver(state);
    return;
  }
  if (action === "end-run") {
    gameState = endRun(currentState());
    selectedId = null;
    eraseMode = false;
    render();
    playEffects(event, "game-over");
    announce(`Run ended. Final score: ${currentState().score}.`);
    updateLifecycleForGameOver(currentState());
    return;
  }
  if (action === "theme") {
    currentTheme = currentTheme === "light" ? "dark" : "light";
    const saved = gameContext?.storage.write("preferences", THEME_KEY, THEME_VERSION, currentTheme);
    render();
    announce(`Switched to ${currentTheme} theme.${saved?.warning ? ` ${saved.warning.message}` : ""}`);
    return;
  }
  if (action === "sound") {
    const context = gameContext;
    if (!context) return;
    soundEnabled = !context.settings.value.effectsEnabled;
    const result = context.settings.update({ effectsEnabled: soundEnabled });
    soundEnabled = result.settings.effectsEnabled;
    render();
    announce(`Sound effects ${soundEnabled ? "on" : "off"}.${result.warning ? ` ${result.warning.message}` : ""}`);
    if (soundEnabled) playEffects(event, "resume");
    return;
  }
  if (action === "pause") {
    playEffects(event, "pause");
    return;
  }
  if (action === "resume") {
    startMusicFromGesture(event);
    playEffects(event, "resume");
    return;
  }
  const canvas = gameContext?.canvas;
  if (target === canvas && canvas) {
    if (eraseMode) {
      const cell = boardCellFromPointer(canvas, (event as MouseEvent).clientX, (event as MouseEvent).clientY);
      if (!cell) return;
      const placementId = currentState().board[cell.y * BOARD_SIZE + cell.x] ?? 0;
      if (placementId === 0) {
        announce("Choose an occupied cell belonging to a placed piece.");
        return;
      }
      openEraseConfirmation(placementId);
      return;
    }
    const origin = boardOriginFromPointer(canvas, (event as MouseEvent).clientX, (event as MouseEvent).clientY);
    if (origin) attemptPlacement(origin, event);
  }
}

function onPointerDown(event: PointerEvent): void {
  const status = currentState().status;
  if (!event.isPrimary || event.button !== 0 || eraseMode ||
      (status !== "playing" && status !== "recovery")) return;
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
    if (origin) attemptPlacement(origin, event);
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
  if (disposed || !gameState || gameContext?.signal.aborted) return;
  if (isTextEntry(event.target)) return;
  const slot = trayShortcutSlot(event, false);
  if (slot !== null) {
    const state = gameState;
    if ((state.status !== "playing" && state.status !== "recovery") ||
        gameContext?.lifecycle.state !== "playing") return;
    const piece = availableTrayPiece(state.tray, slot);
    if (!piece) return;
    event.preventDefault();
    setSelection(piece.instanceId);
    return;
  }
  const canvas = gameContext?.canvas;
  if (event.key === "Escape") {
    if (gameView?.eraseDialog.open) {
      event.preventDefault();
      closeEraseConfirmation();
      gameView.eraseButton.focus();
    } else if (eraseMode) {
      event.preventDefault();
      eraseMode = false;
      highlightedPlacementId = null;
      render();
      announce("Erase selection canceled.");
    } else if (selectedId !== null) {
      event.preventDefault();
      cancelSelection();
    }
    return;
  }
  if (event.key.toLowerCase() === "r" && selectedId !== null) {
    event.preventDefault();
    rotateSelected(event);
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
    if (previewOrigin) attemptPlacement(previewOrigin, event);
    return;
  }

  const { width, height } = getPieceBounds(piece.cells);
  const origin = previewOrigin ?? centerOrigin(piece);
  let { x, y } = origin;
  if (event.key === "ArrowLeft") x -= 1;
  else if (event.key === "ArrowRight") x += 1;
  else if (event.key === "ArrowUp") y -= 1;
  else if (event.key === "ArrowDown") y += 1;
  else return;
  event.preventDefault();
  previewOrigin = {
    x: Math.max(-width + 1, Math.min(BOARD_SIZE - 1, x)),
    y: Math.max(-height + 1, Math.min(BOARD_SIZE - 1, y)),
  };
  render();
}

function onInput(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.dataset.gameSetting !== "music-volume") return;
  const context = gameContext;
  if (!context || disposed || context.signal.aborted) return;
  const result = context.settings.update({ musicVolume: Number(target.value) });
  if (result.warning) announce(result.warning.message);
}

function render(): void {
  if (disposed || !gameState || !gameView) return;
  const state = gameState;
  const view = gameView;
  const settings = gameContext?.settings.value;
  renderGameView(
    view,
    state,
    selectedId,
    newBestThisRun,
    currentTheme,
    soundEnabled,
    settings?.musicEnabled ?? true,
    settings?.musicVolume ?? 0.7,
    eraseMode,
  );
  const canvas = gameContext?.canvas;
  if (!canvas) return;
  const validity = drawBoard(
    canvas,
    state,
    selectedPiece(),
    previewOrigin,
    currentTheme,
    highlightedPlacementId,
  );
  view.preview.textContent = eraseMode
    ? "Choose an occupied piece to preview every surviving cell before erasing."
    : !selectedPiece() || !previewOrigin
      ? "Select a piece to begin."
      : placementFailureText(state, selectedPiece()!, previewOrigin);
  if (validity === null && selectedPiece() && previewOrigin) {
    view.preview.textContent = "The board preview is unavailable.";
  }
}

function announce(message: string): void {
  if (gameView) gameView.status.textContent = message;
}

function clearSessionReferences(): void {
  disposed = true;
  for (const oscillator of activeOscillators) {
    try {
      oscillator.stop();
    } catch {}
  }
  activeOscillators.clear();
  pendingPointer = null;
  suppressedClickButton = null;
  selectedId = null;
  previewOrigin = null;
  highlightedPlacementId = null;
  pendingEraseId = null;
  eraseMode = false;
  gameContext = null;
  gameState = null;
  gameView = null;
  musicPlayer?.dispose();
  musicPlayer = null;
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
    musicPlayer = new PuzzleMusicPlayer(
      context.audio,
      context.settings,
      undefined,
      () => {
        if (disposed || musicFailureAnnounced) return;
        musicFailureAnnounced = true;
        announce("Background music is unavailable; gameplay continues normally.");
      },
    );
    selectedId = null;
    previewOrigin = null;
    newBestThisRun = false;
    pendingPointer = null;
    suppressedClickButton = null;
    eraseMode = false;
    highlightedPlacementId = null;
    pendingEraseId = null;
    audioFailureAnnounced = false;
    musicFailureAnnounced = false;
    activeOscillators.clear();

    const storage = context.storage.read("progress", BEST_SCORE_KEY, {
      version: BEST_SCORE_VERSION,
      defaultValue: 0,
      validate: isBestScore,
    });
    const savedTheme = context.storage.read("preferences", THEME_KEY, {
      version: THEME_VERSION,
      defaultValue: null,
      validate: (value: unknown): value is GameTheme | null => value === null || isThemePreference(value),
    });
    const systemTheme = typeof globalThis.matchMedia === "function" &&
      globalThis.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    currentTheme = savedTheme.value ?? systemTheme;
    soundEnabled = context.settings.value.effectsEnabled;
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
    context.resources.listen(context.container, "input", onInput);

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        if (gameContext?.canvas && gameState) {
          drawBoard(
            gameContext.canvas,
            gameState,
            selectedPiece(),
            previewOrigin,
            currentTheme,
            highlightedPlacementId,
          );
        }
      });
      observer.observe(canvas);
      context.resources.defer(() => observer.disconnect());
    } else {
      context.resources.listen(globalThis.window, "resize", () => {
        if (gameContext?.canvas && gameState) {
          drawBoard(
            gameContext.canvas,
            gameState,
            selectedPiece(),
            previewOrigin,
            currentTheme,
            highlightedPlacementId,
          );
        }
      });
    }

    const unsubscribeSettings = context.settings.subscribe((settings) => {
      soundEnabled = settings.effectsEnabled;
      context.container.dataset.reducedMotion = String(settings.reducedMotion);
      render();
    });
    context.resources.defer(unsubscribeSettings);
    const unsubscribeLifecycle = context.lifecycle.subscribe((state) => {
      if (state === "completed") {
        musicPlayer?.dispose();
        musicPlayer = null;
      }
    });
    context.resources.defer(unsubscribeLifecycle);
    context.resources.defer(() => {
      musicPlayer?.dispose();
      musicPlayer = null;
    });
    context.resources.defer(clearSessionReferences);

    render();
    if (storage.warning) {
      announce(`${storage.warning.message} Your best score starts at ${storage.value}.`);
    } else if (savedTheme.warning) {
      announce(`${savedTheme.warning.message} Using your system theme.`);
    } else {
      announce("Place pieces to complete rows or columns. Abilities are earned as you progress.");
    }
  },

  start(): void {
    gameState = startGame(currentState());
    musicPlayer?.startIfAudioReady();
    selectedId = null;
    previewOrigin = null;
    render();
    announce("Game started. Select a piece and place it on the board.");
  },

  pause(): void {
    gameState = pauseGame(currentState());
    musicPlayer?.pause();
    render();
    announce("Game paused. Your board and run progress are preserved.");
    currentView().resumeButton.focus();
  },

  resume(): void {
    gameState = resumeGame(currentState());
    musicPlayer?.resume();
    render();
    announce("Game resumed.");
    currentView().canvas.focus();
  },

  complete(): void {
    const state = currentState();
    if (state.status === "completed") return;
    gameState = { ...state, status: "completed", pausedFrom: null };
    musicPlayer?.dispose();
    musicPlayer = null;
    selectedId = null;
    previewOrigin = null;
    render();
  },

  dispose(): void {
    clearSessionReferences();
  },
};

export default classicBlockPuzzle;
