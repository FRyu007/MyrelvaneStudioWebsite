import {
  getEraseCandidates,
  type GameState,
  type PieceInstance,
} from "./engine.ts";
import { getPieceColor } from "./colors.ts";
import { getPieceBounds, getPieceTemplate } from "./pieces.ts";

export type GameTheme = "light" | "dark";

export interface GameView {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly score: HTMLElement;
  readonly bestScore: HTMLElement;
  readonly level: HTMLElement;
  readonly objectives: HTMLElement;
  readonly tray: HTMLElement;
  readonly status: HTMLElement;
  readonly preview: HTMLElement;
  readonly startButton: HTMLButtonElement;
  readonly pauseButton: HTMLButtonElement;
  readonly rotateButton: HTMLButtonElement;
  readonly reverseButton: HTMLButtonElement;
  readonly eraseButton: HTMLButtonElement;
  readonly themeButton: HTMLButtonElement;
  readonly soundButton: HTMLButtonElement;
  readonly bgmButton: HTMLButtonElement;
  readonly bgmVolume: HTMLInputElement;
  readonly bgmVolumeValue: HTMLOutputElement;
  readonly restartButton: HTMLButtonElement;
  readonly pausePanel: HTMLElement;
  readonly resumeButton: HTMLButtonElement;
  readonly gameOverPanel: HTMLElement;
  readonly finalScore: HTMLElement;
  readonly newBest: HTMLElement;
  readonly levelPanel: HTMLElement;
  readonly levelHeading: HTMLElement;
  readonly levelReward: HTMLElement;
  readonly continueButton: HTMLButtonElement;
  readonly recoveryPanel: HTMLElement;
  readonly recoveryText: HTMLElement;
  readonly endRunButton: HTMLButtonElement;
  readonly eraseTargets: HTMLElement;
  readonly eraseDialog: HTMLDialogElement;
  readonly eraseDialogTitle: HTMLElement;
  readonly eraseDialogDescription: HTMLElement;
  readonly eraseConfirmButton: HTMLButtonElement;
  readonly eraseCancelButton: HTMLButtonElement;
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

function createEraseDialog(): {
  dialog: HTMLDialogElement;
  title: HTMLElement;
  description: HTMLElement;
  confirm: HTMLButtonElement;
  cancel: HTMLButtonElement;
} {
  const dialog = createElement("dialog", "cbp-erase-dialog");
  dialog.setAttribute("aria-labelledby", "cbp-erase-title");
  dialog.setAttribute("aria-describedby", "cbp-erase-description");
  const title = createElement("h2", "cbp-panel-title", "Erase this placed piece?");
  title.id = "cbp-erase-title";
  const description = createElement("p", "cbp-erase-description", "");
  description.id = "cbp-erase-description";
  const actions = createElement("div", "cbp-dialog-actions");
  const cancel = createActionButton("erase-cancel", "Cancel");
  const confirm = createActionButton("erase-confirm", "Erase piece", "cbp-button cbp-button-danger");
  actions.append(cancel, confirm);
  dialog.append(title, description, actions);
  return { dialog, title, description, confirm, cancel };
}

export function createGameView(container: HTMLElement, canvas: HTMLCanvasElement): GameView {
  const root = container.closest<HTMLElement>(".cbp-page") ?? container;
  const header = createElement("header", "cbp-game-header");
  const backLink = createElement("a", "cbp-back-link", "← Games");
  backLink.href = "/vyrelm/games/";
  backLink.setAttribute("aria-label", "Back to all games");
  const levelInfo = createElement("div", "cbp-level-info");
  const level = createElement("strong", "cbp-level-value", "Level 1");
  levelInfo.append(level);

  const scoreGroup = createElement("div", "cbp-score-group");
  const current = createScoreCard("Score", "0");
  const best = createScoreCard("Best", "0");
  scoreGroup.append(current.card, best.card);

  const preferences = createElement("div", "cbp-preferences");
  const themeButton = createActionButton("theme", "Dark theme", "cbp-button cbp-button-compact");
  themeButton.setAttribute("aria-label", "Switch to dark theme");
  const soundButton = createActionButton("sound", "Sound on", "cbp-button cbp-button-compact");
  soundButton.setAttribute("aria-label", "Turn sound effects off");
  const audioSettings = createElement("details", "cbp-audio-settings");
  const audioSummary = createElement("summary", "cbp-button cbp-button-compact", "Audio");
  audioSummary.setAttribute("aria-label", "Audio settings");
  const audioPanel = createElement("div", "cbp-audio-settings-panel");
  const bgmButton = createActionButton("bgm-toggle", "BGM on", "cbp-button cbp-button-compact");
  bgmButton.setAttribute("aria-pressed", "true");
  bgmButton.setAttribute("aria-label", "Turn background music off");
  const bgmVolumeLabel = createElement("label", "cbp-audio-volume", "BGM volume");
  const bgmVolume = createElement("input", "cbp-audio-volume-input");
  bgmVolume.type = "range";
  bgmVolume.min = "0";
  bgmVolume.max = "1";
  bgmVolume.step = "0.01";
  bgmVolume.value = "0.7";
  bgmVolume.dataset.gameSetting = "music-volume";
  bgmVolume.setAttribute("aria-label", "Background music volume");
  const bgmVolumeValue = createElement("output", "cbp-audio-volume-value", "70%");
  bgmVolumeLabel.append(bgmVolume, bgmVolumeValue);
  audioPanel.append(bgmButton, bgmVolumeLabel);
  audioSettings.append(audioSummary, audioPanel);
  preferences.append(themeButton, soundButton, audioSettings);
  header.append(backLink, levelInfo, scoreGroup, preferences);

  const layout = createElement("div", "cbp-game-layout");
  const boardPanel = createElement("section", "cbp-board-panel");
  boardPanel.setAttribute("aria-label", "Puzzle board");
  canvas.className = "cbp-board";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "application");
  canvas.setAttribute("aria-label", "8 by 8 puzzle board. Use arrow keys to position a selected piece.");
  canvas.setAttribute("aria-describedby", "cbp-board-instructions");
  const instructions = createElement(
    "p",
    "cbp-visually-hidden",
    "Select a tray piece. Use the Rotate or Reverse buttons to spend a charge, arrow keys to choose a position, Enter to place, and Escape to cancel.",
  );
  instructions.id = "cbp-board-instructions";
  const preview = createElement("p", "cbp-preview-feedback", "Select a piece to begin.");
  preview.setAttribute("aria-live", "off");
  boardPanel.append(canvas, instructions, preview);

  const sidePanel = createElement("section", "cbp-side-panel");
  const objectives = createElement("div", "cbp-objectives");
  objectives.setAttribute("role", "group");
  objectives.setAttribute("aria-label", "Level objectives");
  const trayHeading = createElement("h2", "cbp-section-title", "Your pieces");
  const keyboardHint = createElement("p", "cbp-keyboard-hint", "A LEFT | S MIDDLE | D RIGHT");
  const tray = createElement("div", "cbp-piece-tray");
  tray.setAttribute("aria-label", "Current tray");
  tray.setAttribute("role", "group");

  const controls = createElement("div", "cbp-controls");
  const startButton = createActionButton("start", "Start game", "cbp-button cbp-button-primary");
  const rotateButton = createActionButton("rotate", "Rotate (0)");
  rotateButton.setAttribute("aria-label", "Rotate selected piece clockwise; 0 charges");
  const reverseButton = createActionButton("reverse", "Reverse (0)");
  reverseButton.setAttribute("aria-label", "Mirror selected piece horizontally; 0 charges");
  const eraseButton = createActionButton("erase-mode", "Erase (0)");
  eraseButton.setAttribute("aria-label", "Select a placed piece to erase; 0 charges");
  const pauseButton = createActionButton("pause", "Pause");
  const restartButton = createActionButton("restart", "Restart");
  controls.append(startButton, rotateButton, reverseButton, eraseButton, pauseButton, restartButton);

  const eraseTargets = createElement("div", "cbp-erase-targets");
  eraseTargets.hidden = true;
  const eraseHeading = createElement("h3", "cbp-section-subtitle", "Choose a placed piece");
  const eraseHelp = createElement("p", "cbp-help-text", "Every surviving cell from the chosen placement will be erased.");
  const eraseTargetList = createElement("div", "cbp-erase-target-list");
  eraseTargets.append(eraseHeading, eraseHelp, eraseTargetList);

  const status = createElement("p", "cbp-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  sidePanel.append(objectives, trayHeading, keyboardHint, tray, controls, eraseTargets, status);

  const pausePanel = createElement("section", "cbp-state-panel");
  pausePanel.hidden = true;
  pausePanel.setAttribute("aria-labelledby", "cbp-paused-title");
  const pauseHeading = createElement("h2", "cbp-panel-title", "Paused");
  pauseHeading.id = "cbp-paused-title";
  const resumeButton = createActionButton("resume", "Resume", "cbp-button cbp-button-primary");
  const pausedRestart = createActionButton("restart", "Restart");
  pausePanel.append(pauseHeading, resumeButton, pausedRestart);

  const levelPanel = createElement("section", "cbp-state-panel cbp-level-panel");
  levelPanel.hidden = true;
  levelPanel.setAttribute("aria-labelledby", "cbp-level-complete-title");
  const levelHeading = createElement("h2", "cbp-panel-title", "Level complete");
  levelHeading.id = "cbp-level-complete-title";
  const levelReward = createElement("p", "cbp-reward-detail", "");
  const continueButton = createActionButton("continue", "Continue", "cbp-button cbp-button-primary");
  levelPanel.append(levelHeading, levelReward, continueButton);

  const recoveryPanel = createElement("section", "cbp-state-panel cbp-recovery-panel");
  recoveryPanel.hidden = true;
  recoveryPanel.setAttribute("aria-labelledby", "cbp-recovery-title");
  const recoveryHeading = createElement("h2", "cbp-panel-title", "Recovery");
  recoveryHeading.id = "cbp-recovery-title";
  const recoveryText = createElement(
    "p",
    "cbp-recovery-text",
    "No current piece fits. Use a charged ability to recover, or end the run.",
  );
  const endRunButton = createActionButton("end-run", "End run");
  recoveryPanel.append(recoveryHeading, recoveryText, endRunButton);

  const gameOverPanel = createElement("section", "cbp-state-panel cbp-game-over");
  gameOverPanel.hidden = true;
  gameOverPanel.setAttribute("aria-labelledby", "cbp-game-over-title");
  const gameOverHeading = createElement("h2", "cbp-panel-title", "Run complete");
  gameOverHeading.id = "cbp-game-over-title";
  const finalScore = createElement("p", "cbp-final-score", "Final score: 0");
  const newBest = createElement("p", "cbp-new-best", "New best score!");
  newBest.hidden = true;
  const playAgain = createActionButton("restart", "New game", "cbp-button cbp-button-primary");
  gameOverPanel.append(gameOverHeading, finalScore, newBest, playAgain);

  const eraseDialog = createEraseDialog();
  layout.append(boardPanel, sidePanel);
  container.classList.add("cbp-game");
  container.replaceChildren(header, layout, pausePanel, levelPanel, recoveryPanel, gameOverPanel, eraseDialog.dialog);
  root.dataset.theme = "light";

  return {
    root,
    canvas,
    score: current.value,
    bestScore: best.value,
    level,
    objectives,
    tray,
    status,
    preview,
    startButton,
    pauseButton,
    rotateButton,
    reverseButton,
    eraseButton,
    themeButton,
    soundButton,
    bgmButton,
    bgmVolume,
    bgmVolumeValue,
    restartButton,
    pausePanel,
    resumeButton,
    gameOverPanel,
    finalScore,
    newBest,
    levelPanel,
    levelHeading,
    levelReward,
    continueButton,
    recoveryPanel,
    recoveryText,
    endRunButton,
    eraseTargets,
    eraseDialog: eraseDialog.dialog,
    eraseDialogTitle: eraseDialog.title,
    eraseDialogDescription: eraseDialog.description,
    eraseConfirmButton: eraseDialog.confirm,
    eraseCancelButton: eraseDialog.cancel,
  };
}

function updatePieceButton(
  button: HTMLButtonElement,
  piece: PieceInstance,
  slot: number,
  selected: boolean,
  enabled: boolean,
): void {
  const template = getPieceTemplate(piece.templateId);
  const color = getPieceColor(piece.color);
  const { width, height } = getPieceBounds(piece.cells);
  button.dataset.pieceInstance = String(piece.instanceId);
  button.dataset.pieceSlot = String(slot + 1);
  button.dataset.pieceColor = piece.color;
  button.disabled = !enabled || piece.consumed;
  button.setAttribute("aria-pressed", String(selected));
  button.setAttribute(
    "aria-label",
    `Piece ${slot + 1}: ${template.name}, ${color.name}, ${template.cells.length} cells${piece.consumed ? ", used" : ""}`,
  );
  button.classList.toggle("is-selected", selected);
  button.classList.toggle("is-consumed", piece.consumed);

  const shape = createElement("span", "cbp-piece-shape");
  shape.style.gridTemplateColumns = `repeat(${width}, minmax(0, 1fr))`;
  shape.style.gridTemplateRows = `repeat(${height}, minmax(0, 1fr))`;
  shape.style.width = `${Math.min(width * 17, 68)}px`;
  shape.style.height = `${Math.min(height * 17, 68)}px`;
  shape.setAttribute("aria-hidden", "true");
  for (const cell of piece.cells) {
    const block = createElement("span", "cbp-piece-cell");
    block.style.gridColumnStart = String(cell.x + 1);
    block.style.gridRowStart = String(cell.y + 1);
    shape.append(block);
  }

  const label = createElement("span", "cbp-piece-name", template.name);
  const stateLabel = createElement("span", "cbp-piece-state", `${color.name} · ${piece.consumed ? "Used" : "Ready"}`);
  button.replaceChildren(shape, label, stateLabel);
}

function createPieceButton(piece: PieceInstance, slot: number, selected: boolean, enabled: boolean): HTMLButtonElement {
  const button = createElement("button", "cbp-piece-button");
  button.type = "button";
  updatePieceButton(button, piece, slot, selected, enabled);
  return button;
}

function updateEraseTargets(view: GameView, state: GameState, enabled: boolean): void {
  const current = Array.from(view.eraseTargets.querySelectorAll<HTMLButtonElement>("[data-erase-placement]"));
  const candidates = getEraseCandidates(state);
  if (!view.eraseTargets.hidden && (current.length !== candidates.length ||
    candidates.some((candidate, index) => current[index]?.dataset.erasePlacement !== String(candidate.placementId)))) {
    const heading = view.eraseTargets.querySelector("h3");
    const help = view.eraseTargets.querySelector("p");
    view.eraseTargets.replaceChildren(
      ...(heading ? [heading] : []),
      ...(help ? [help] : []),
      ...candidates.map((candidate) => {
        const button = createActionButton("erase-target", "");
        button.dataset.erasePlacement = String(candidate.placementId);
        button.textContent = `${getPieceTemplate(candidate.templateId).name} — ${candidate.survivingCellCount} cells`;
        button.disabled = !enabled;
        return button;
      }),
    );
  } else {
    current.forEach((button, index) => {
      const candidate = candidates[index];
      button.disabled = !enabled;
      if (candidate) button.textContent = `${getPieceTemplate(candidate.templateId).name} — ${candidate.survivingCellCount} cells`;
    });
  }
}

export function renderGameView(
  view: GameView,
  state: GameState,
  selectedId: number | null,
  newBestThisRun: boolean,
  theme: GameTheme,
  soundEnabled: boolean,
  musicEnabled: boolean,
  musicVolume: number,
  eraseMode: boolean,
): void {
  const active = state.status === "playing" || state.status === "recovery";
  view.root.dataset.theme = theme;
  view.score.textContent = String(state.score);
  view.bestScore.textContent = String(state.bestScore);
  view.level.textContent = `Level ${state.level}`;
  view.objectives.replaceChildren(...state.objectives.map((objective) => {
    const color = getPieceColor(objective.color);
    const item = createElement("div", "cbp-objective");
    item.dataset.objectiveColor = objective.color;
    item.setAttribute("aria-label", `${color.name}: ${objective.cleared} of ${objective.target} blocks cleared`);
    const icon = createElement("span", "cbp-objective-icon", color.pattern);
    icon.setAttribute("aria-hidden", "true");
    const name = createElement("span", "cbp-objective-name", color.name);
    const count = createElement("strong", "cbp-objective-count", `${objective.cleared}/${objective.target}`);
    const progress = createElement("span", "cbp-objective-progress");
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", `${color.name} objective progress`);
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", String(objective.target));
    progress.setAttribute("aria-valuenow", String(objective.cleared));
    const fill = createElement("span", "cbp-objective-fill");
    fill.style.width = `${Math.min(100, objective.cleared / objective.target * 100)}%`;
    fill.dataset.objectiveFill = "";
    progress.append(fill);
    item.append(icon, name, count, progress);
    return item;
  }));

  const existingButtons = Array.from(view.tray.querySelectorAll<HTMLButtonElement>("[data-piece-instance]"));
  const matchesCurrentTray = existingButtons.length === state.tray.length &&
    state.tray.every((piece, index) => existingButtons[index]?.dataset.pieceInstance === String(piece.instanceId));
  if (!matchesCurrentTray) {
    view.tray.replaceChildren(...state.tray.map((piece, index) => createPieceButton(
      piece,
      index,
      piece.instanceId === selectedId,
      active,
    )));
  } else {
    state.tray.forEach((piece, index) => {
      const button = existingButtons[index];
      if (button) updatePieceButton(button, piece, index, piece.instanceId === selectedId, active);
    });
  }

  view.startButton.hidden = state.status !== "ready";
  view.pauseButton.hidden = state.status !== "playing" && state.status !== "recovery" &&
    state.status !== "level-complete";
  view.rotateButton.hidden = !active;
  view.reverseButton.hidden = !active;
  view.eraseButton.hidden = !active;
  view.rotateButton.textContent = `Rotate (${state.abilityCharges.rotate})`;
  view.reverseButton.textContent = `Reverse (${state.abilityCharges.reverse})`;
  view.eraseButton.textContent = eraseMode ? "Cancel erase" : `Erase (${state.abilityCharges.erase})`;
  view.rotateButton.disabled = !active || state.abilityCharges.rotate === 0 || selectedId === null;
  view.reverseButton.disabled = !active || state.abilityCharges.reverse === 0 || selectedId === null;
  view.eraseButton.disabled = !active || state.abilityCharges.erase === 0 || getEraseCandidates(state).length === 0;
  view.rotateButton.setAttribute("aria-label", `Rotate selected piece clockwise; ${state.abilityCharges.rotate} charges`);
  view.reverseButton.setAttribute("aria-label", `Mirror selected piece horizontally; ${state.abilityCharges.reverse} charges`);
  view.eraseButton.setAttribute("aria-label", `${eraseMode ? "Cancel erase selection" : "Select a placed piece to erase"}; ${state.abilityCharges.erase} charges`);
  view.restartButton.hidden = state.status === "completed";
  view.pausePanel.hidden = state.status !== "paused";
  view.gameOverPanel.hidden = state.status !== "completed";
  view.levelPanel.hidden = state.status !== "level-complete";
  view.recoveryPanel.hidden = state.status !== "recovery";
  view.eraseTargets.hidden = !eraseMode;
  updateEraseTargets(view, state, active);

  view.themeButton.textContent = theme === "light" ? "Dark theme" : "Light theme";
  view.themeButton.setAttribute("aria-label", `Switch to ${theme === "light" ? "dark" : "light"} theme`);
  view.soundButton.textContent = soundEnabled ? "Sound on" : "Sound off";
  view.soundButton.setAttribute("aria-label", `Turn sound effects ${soundEnabled ? "off" : "on"}`);
  view.bgmButton.textContent = musicEnabled ? "BGM on" : "BGM off";
  view.bgmButton.setAttribute("aria-pressed", String(musicEnabled));
  view.bgmButton.setAttribute("aria-label", `Turn background music ${musicEnabled ? "off" : "on"}`);
  view.bgmVolume.value = String(musicVolume);
  view.bgmVolumeValue.value = `${Math.round(musicVolume * 100)}%`;
  view.finalScore.textContent = `Final score: ${state.score} · Best: ${state.bestScore}`;
  view.newBest.hidden = !newBestThisRun;

  if (state.status === "level-complete") {
    view.levelHeading.textContent = `Level ${state.level} complete`;
    const completed = state.objectives.map((objective) => {
      const color = getPieceColor(objective.color);
      return `${color.name} ${objective.cleared}/${objective.target}`;
    }).join(", ");
    const reward = state.levelReward
      ? ` Reward: +1 Rotate, +1 Reverse, +1 Erase${state.levelReward.random.length
          ? `, plus two random charges: ${state.levelReward.random.map((ability) => ability[0]!.toUpperCase() + ability.slice(1)).join(" and ")}`
          : ""}.`
      : "";
    view.levelReward.textContent =
      `Objectives complete: ${completed}.${reward} Board, score, and unused pieces carry forward. Continue to Level ${state.level + 1}.`;
  }
  view.recoveryText.textContent = `No unused piece fits. Rotate: ${state.abilityCharges.rotate}; Reverse: ${state.abilityCharges.reverse}; Erase: ${state.abilityCharges.erase}. Use an available ability or end the run.`;
  view.canvas.setAttribute(
    "aria-label",
    `8 by 8 puzzle board. Level ${state.level}; ${state.objectives.map((objective) => `${getPieceColor(objective.color).name} ${objective.cleared} of ${objective.target}`).join(", ")}; score ${state.score}, best ${state.bestScore}. Use arrow keys to position a selected piece.`,
  );
}
