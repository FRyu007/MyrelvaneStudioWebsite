export type GameRuntimeErrorCode =
  | "unknown-game"
  | "game-not-implemented"
  | "game-not-playable"
  | "module-load-failed"
  | "unsupported-capability"
  | "runtime-failed"
  | "disposed";

const playerMessages: Readonly<Record<GameRuntimeErrorCode, string>> = {
  "unknown-game": "That game could not be found.",
  "game-not-implemented": "This game is not available yet.",
  "game-not-playable": "This game is not available yet.",
  "module-load-failed": "The game could not be loaded. Please try again.",
  "unsupported-capability": "This browser does not support a feature this game needs.",
  "runtime-failed": "The game encountered a problem. Please try again.",
  disposed: "This game session has ended.",
};

export class GameRuntimeError extends Error {
  readonly code: GameRuntimeErrorCode;
  readonly userMessage: string;

  constructor(code: GameRuntimeErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "GameRuntimeError";
    this.code = code;
    this.userMessage = playerMessages[code];
  }
}
