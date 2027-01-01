import type { GameState, PieceInstance } from "./engine.ts";
import { getPieceOrientation, getPieceTemplate } from "./pieces.ts";

export interface GameView {
  readonly canvas: HTMLCanvasElement;
  readonly score: HTMLElement;
  readonly bestScore: HTMLElement;
  readonly tray: HTMLElement;
  readonly status: HTMLElement;
  readonly preview: HTMLElement;
  readonly startButton: HTMLButtonElement;
  readonly pauseButton: HTMLButtonElement;
  readonly rotateButton: HTMLButtonElement;
  readonly restartButton: HTMLButtonElement;
  readonly pausePanel: HTMLElement;
  readonly resumeButton: HTMLButtonElement;
  readonly gameOverPanel: HTMLElement;
  readonly finalScore: HTMLElement;
  readonly newBest: HTMLElement;
}

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createActionButton(action: string, label: string, className = "cbp-button"): HTMLButtonElement {
  const button = createElement("button", className, label);
  button.type = "button";
  button.dataset.gameAction = action;
  return button;
}

function createScoreCard(label: string, value: string): { card: HTMLElement; value: HTMLElement } {
  const card = createElement("div", "cbp-score-card");
  const name = createElement("span", "cbp-score-label", label);
  const score = createElement("strong", "cbp-score-value", value);
  card.append(name, score);
  return { card, value: score };
}

export function createGameView(container: HTMLElement, canvas: HTMLCanvasElement): GameView {
  const header = createElement("header", "cbp-game-header");
  const scoreGroup = createElement("div", "cbp-score-group");
  const current = createScoreCard("Score", "0");
  const best = createScoreCard("Best", "0");
  scoreGroup.append(current.card, best.card);
  header.append(scoreGroup);

  const layout = createElement("div", "cbp-game-layout");
  const boardPanel = createElement("section", "cbp-board-panel");
  boardPanel.setAttribute("aria-label", "Puzzle board");
  canvas.className = "cbp-board";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "application");
  canvas.setAttribute("aria-label", "10 by 10 puzzle board. Use arrow keys to position a selected piece.");
  canvas.setAttribute("aria-describedby", "cbp-board-instructions");
  const instructions = createElement(
    "p",
    "cbp-visually-hidden",
    "Select a tray piece or focus the board and press 1, 2, or 3. Use arrow keys to choose a position, R to rotate, Enter to place, and Escape to cancel.",
  );
  instructions.id = "cbp-board-instructions";
  const preview = createElement("p", "cbp-preview-feedback", "Select a piece to begin.");
  boardPanel.append(canvas, instructions, preview);

  const sidePanel = createElement("section", "cbp-side-panel");
  const trayHeading = createElement("h2", "cbp-section-title", "Your pieces");
  const tray = createElement("div", "cbp-piece-tray");
  tray.setAttribute("aria-label", "Available pieces");
  tray.setAttribute("role", "group");

  const controls = createElement("div", "cbp-controls");
  const startButton = createActionButton("start", "Start game", "cbp-button cbp-button-primary");
  const rotateButton = createActionButton("rotate", "Rotate clockwise");
  rotateButton.setAttribute("aria-label", "Rotate selected piece clockwise");
  const pauseButton = createActionButton("pause", "Pause");
  const restartButton = createActionButton("restart", "Restart");
  controls.append(startButton, rotateButton, pauseButton, restartButton);

  const status = createElement("p", "cbp-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  const previewRegion = preview;
  previewRegion.setAttribute("aria-live", "off");

  sidePanel.append(trayHeading, tray, controls, status);

  const pausePanel = createElement("section", "cbp-state-panel");
  pausePanel.hidden = true;
  pausePanel.setAttribute("aria-labelledby", "cbp-paused-title");
  const pauseHeading = createElement("h2", "cbp-panel-title", "Paused");
  pauseHeading.id = "cbp-paused-title";
  const resumeButton = createActionButton("resume", "Resume", "cbp-button cbp-button-primary");
  const pausedRestart = createActionButton("restart", "Restart");
  pausePanel.append(pauseHeading, resumeButton, pausedRestart);

  const gameOverPanel = createElement("section", "cbp-state-panel cbp-game-over");
  gameOverPanel.hidden = true;
  gameOverPanel.setAttribute("aria-labelledby", "cbp-game-over-title");
  const gameOverHeading = createElement("h2", "cbp-panel-title", "No available pieces fit");
  gameOverHeading.id = "cbp-game-over-title";
  const finalScore = createElement("p", "cbp-final-score", "Final score: 0");
  const newBest = createElement("p", "cbp-new-best", "New best score!");
  newBest.hidden = true;
  const playAgain = createActionButton("restart", "New game", "cbp-button cbp-button-primary");
  gameOverPanel.append(gameOverHeading, finalScore, newBest, playAgain);

  layout.append(boardPanel, sidePanel);
  container.classList.add("cbp-game");
  container.replaceChildren(header, layout, pausePanel, gameOverPanel);

  return {
    canvas,
    score: current.value,
    bestScore: best.value,
    tray,
    status,
    preview,
    startButton,
    pauseButton,
    rotateButton,
    restartButton,
    pausePanel,
    resumeButton,
    gameOverPanel,
    finalScore,
    newBest,
  };
}

function updatePieceButton(
  button: HTMLButtonElement,
  piece: PieceInstance,
  selected: boolean,
  enabled: boolean,
): void {
  const template = getPieceTemplate(piece.templateId);
  const orientation = getPieceOrientation(piece.templateId, piece.rotation);
  button.dataset.pieceInstance = String(piece.instanceId);
  button.dataset.pieceColor = String(["purple", "cyan", "coral", "lime"][piece.instanceId % 4]);
  button.disabled = !enabled || piece.consumed;
  button.setAttribute("aria-pressed", String(selected));
  button.setAttribute(
    "aria-label",
    `Piece ${piece.instanceId % 3 + 1}: ${template.name}, ${template.cells.length} cells${piece.consumed ? ", used" : ""}`,
  );
  button.classList.toggle("is-selected", selected);
  button.classList.toggle("is-consumed", piece.consumed);

  const shape = createElement("span", "cbp-piece-shape");
  shape.style.gridTemplateColumns = `repeat(${orientation.width}, minmax(0, 1fr))`;
  shape.style.gridTemplateRows = `repeat(${orientation.height}, minmax(0, 1fr))`;
  shape.style.width = `${Math.min(orientation.width * 15, 60)}px`;
  shape.style.height = `${Math.min(orientation.height * 15, 60)}px`;
  shape.setAttribute("aria-hidden", "true");
  for (const cell of orientation.cells) {
    const block = createElement("span", "cbp-piece-cell");
    block.style.gridColumnStart = String(cell.x + 1);
    block.style.gridRowStart = String(cell.y + 1);
    shape.append(block);
  }

  const label = createElement("span", "cbp-piece-name", template.name);
  const stateLabel = createElement("span", "cbp-piece-state", piece.consumed ? "Used" : "Ready");
  button.replaceChildren(shape, label, stateLabel);
}

function createPieceButton(piece: PieceInstance, selected: boolean, enabled: boolean): HTMLButtonElement {
  const button = createElement("button", "cbp-piece-button");
  button.type = "button";
  updatePieceButton(button, piece, selected, enabled);
  return button;
}

export function renderGameView(
  view: GameView,
  state: GameState,
  selectedId: number | null,
  newBestThisRun: boolean,
): void {
  view.score.textContent = String(state.score);
  view.bestScore.textContent = String(state.bestScore);
  const existingButtons = Array.from(view.tray.querySelectorAll<HTMLButtonElement>("[data-piece-instance]"));
  const matchesCurrentTray = existingButtons.length === state.tray.length &&
    state.tray.every((piece, index) => existingButtons[index]?.dataset.pieceInstance === String(piece.instanceId));
  if (!matchesCurrentTray) {
    view.tray.replaceChildren(...state.tray.map((piece) => createPieceButton(
      piece,
      piece.instanceId === selectedId,
      state.status === "playing",
    )));
  } else {
    state.tray.forEach((piece, index) => {
      const button = existingButtons[index];
      if (button) updatePieceButton(button, piece, piece.instanceId === selectedId, state.status === "playing");
    });
  }
  view.startButton.hidden = state.status !== "ready";
  view.pauseButton.hidden = state.status !== "playing";
  view.rotateButton.disabled = state.status !== "playing" || selectedId === null;
  view.restartButton.hidden = state.status === "completed";
  view.pausePanel.hidden = state.status !== "paused";
  view.gameOverPanel.hidden = state.status !== "completed";
  view.finalScore.textContent = `Final score: ${state.score}`;
  view.newBest.hidden = !newBestThisRun;
  view.canvas.setAttribute(
    "aria-label",
    `10 by 10 puzzle board. Score ${state.score}; best score ${state.bestScore}. Use arrow keys to position a selected piece.`,
  );
}

export function describePiece(piece: PieceInstance): string {
  const template = getPieceTemplate(piece.templateId);
  return `${template.name}, ${template.cells.length} cells`;
}
