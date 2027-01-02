import type { GameId } from "../../data/games.ts";
import type { AudioChannel, AudioInitializationResult } from "../services/audio.ts";
import type { ScopedGameStorage } from "../services/storage.ts";
import type { SettingsManager } from "../services/settings.ts";
import type { ResourceScope } from "./resources.ts";
import type { LifecycleState } from "./lifecycle.ts";

export interface GameLifecycleApi {
  readonly state: LifecycleState;
  complete(): void;
  subscribe(listener: (state: LifecycleState, previous: LifecycleState) => void): () => void;
}

export interface GameAudioApi {
  readonly available: boolean;
  readonly context: AudioContext | null;
  enableFromUserGesture(event: Event): Promise<AudioInitializationResult>;
  connect(source: AudioNode, channel: AudioChannel): void;
}

export interface GameContext {
  readonly gameId: GameId;
  readonly container: HTMLElement;
  readonly canvas: HTMLCanvasElement | null;
  readonly lifecycle: GameLifecycleApi;
  readonly storage: ScopedGameStorage;
  readonly settings: SettingsManager;
  readonly audio: GameAudioApi;
  readonly resources: ResourceScope;
  readonly signal: AbortSignal;
}

export interface GameModule {
  initialize(context: GameContext): void | Promise<void>;
  start?(): void | Promise<void>;
  pause?(): void | Promise<void>;
  resume?(): void | Promise<void>;
  complete?(): void | Promise<void>;
  dispose?(): void | Promise<void>;
}

export type GameModuleLoader = () => Promise<{ default: GameModule }>;
