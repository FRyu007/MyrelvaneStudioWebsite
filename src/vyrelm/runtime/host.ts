import type { GameId } from "../../data/games.ts";
import { AudioManager } from "../services/audio.ts";
import type { NamespacedStorage } from "../services/storage.ts";
import { createGameStorage } from "../services/storage.ts";
import type { SettingsManager } from "../services/settings.ts";
import { GameRuntimeError } from "./errors.ts";
import type { GameContext, GameModule } from "./game-contract.ts";
import { GameLifecycleController } from "./lifecycle.ts";
import { gameRegistry, type GameRegistry } from "./registry.ts";
import { ResourceScope } from "./resources.ts";

export interface GameHostOptions {
  gameId: GameId;
  container: HTMLElement;
  canvas?: HTMLCanvasElement | null;
  storage: NamespacedStorage;
  settings: SettingsManager;
  audio: AudioManager;
  registry?: GameRegistry;
}

export class GameHost {
  #options: GameHostOptions;
  #lifecycle = new GameLifecycleController();
  #registry: GameRegistry;
  #resources: ResourceScope | null = null;
  #abortController: AbortController | null = null;
  #module: GameModule | null = null;
  #lastError: GameRuntimeError | null = null;
  #pausedForVisibility = false;
  #initialization: Promise<void> | null = null;
  #disposeRequested = false;
  #disposePromise: Promise<void> | null = null;

  constructor(options: GameHostOptions) {
    this.#options = options;
    this.#registry = options.registry ?? gameRegistry;
  }

  get state() {
    return this.#lifecycle.state;
  }

  get lastError(): GameRuntimeError | null {
    return this.#lastError;
  }

  initialize(): Promise<void> {
    if (this.#lifecycle.state === "disposed" || this.#disposeRequested) {
      throw new GameRuntimeError("disposed", "Cannot initialize a disposed game session.");
    }

    this.#lifecycle.beginLoading();
    this.#lastError = null;
    this.#pausedForVisibility = false;
    const operation = this.#initializeSession();
    const trackedOperation = operation.finally(() => {
      if (this.#initialization === trackedOperation) this.#initialization = null;
    });
    this.#initialization = trackedOperation;
    return trackedOperation;
  }

  async #initializeSession(): Promise<void> {
    try {
      const cleanupError = await this.#cleanupCurrent();
      if (cleanupError) throw cleanupError;
      this.#throwIfDisposing();
      this.#resources = new ResourceScope();
      this.#abortController = new AbortController();
      this.#module = await this.#registry.load(this.#options.gameId);
      this.#throwIfDisposing();
      const context = this.#createContext();
      const visibilityDocument = this.#options.container.ownerDocument;
      this.#resources.listen(visibilityDocument, "visibilitychange", () => {
        this.#handleVisibilityChange(visibilityDocument);
      });
      await this.#module.initialize(context);
      this.#throwIfDisposing();
      this.#lifecycle.markReady();
    } catch (error) {
      const failure = this.#toRuntimeError(error);
      this.#lastError = failure;
      await this.#cleanupCurrent();
      this.#lifecycle.fail();
      throw failure;
    }
  }

  async start(): Promise<void> {
    this.#lifecycle.start();
    await this.#runModuleAction(() => this.#module?.start?.());
  }

  async pause(): Promise<void> {
    this.#lifecycle.pause();
    await this.#runModuleAction(() => this.#module?.pause?.());
  }

  async resume(): Promise<void> {
    this.#lifecycle.resume();
    await this.#runModuleAction(() => this.#module?.resume?.());
  }

  async end(): Promise<void> {
    if (this.#lifecycle.state === "completed") return;
    this.#lifecycle.complete();
    this.#pausedForVisibility = false;
    await this.#runModuleAction(() => this.#module?.complete?.());
  }

  dispose(): Promise<void> {
    if (this.#disposePromise) return this.#disposePromise;
    this.#disposeRequested = true;
    this.#abortController?.abort();
    const initialization = this.#initialization;
    this.#disposePromise = (async () => {
      if (initialization) {
        try {
          await initialization;
        } catch {}
      }
      const cleanupError = await this.#cleanupCurrent();
      this.#lifecycle.dispose();
      if (cleanupError) throw cleanupError;
    })();
    return this.#disposePromise;
  }

  #createContext(): GameContext {
    const resources = this.#resources;
    const abortController = this.#abortController;
    if (!resources || !abortController) {
      throw new Error("Game resources are not initialized.");
    }

    const host = this;
    const lifecycle: GameContext["lifecycle"] = {
      get state() {
        return host.#lifecycle.state;
      },
      complete: () => {
        if (host.#lifecycle.state !== "completed") host.#lifecycle.complete();
      },
      subscribe: (listener) => host.#lifecycle.subscribe(listener),
    };

    return {
      gameId: this.#options.gameId,
      container: this.#options.container,
      canvas: this.#options.canvas ?? null,
      lifecycle,
      storage: createGameStorage(this.#options.storage, this.#options.gameId),
      settings: this.#options.settings,
      audio: this.#options.audio,
      resources,
      signal: abortController.signal,
    };
  }

  async #runModuleAction(action: () => void | Promise<void> | undefined): Promise<void> {
    try {
      await action();
    } catch (error) {
      const failure = this.#toRuntimeError(error);
      this.#lastError = failure;
      this.#lifecycle.fail();
      throw failure;
    }
  }

  #handleVisibilityChange(visibilityDocument: Document): void {
    if (visibilityDocument.visibilityState === "hidden" && this.#lifecycle.state === "playing") {
      this.#pausedForVisibility = true;
      void this.pause().catch((error: unknown) => {
        this.#lastError = this.#toRuntimeError(error);
      });
    } else if (
      visibilityDocument.visibilityState === "visible" &&
      this.#pausedForVisibility &&
      this.#lifecycle.state === "paused"
    ) {
      this.#pausedForVisibility = false;
      void this.resume().catch((error: unknown) => {
        this.#lastError = this.#toRuntimeError(error);
      });
    }
  }

  async #cleanupCurrent(): Promise<AggregateError | null> {
    const errors: unknown[] = [];
    this.#abortController?.abort();

    if (this.#module?.dispose) {
      try {
        await this.#module.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    this.#module = null;

    if (this.#resources) {
      try {
        await this.#resources.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    this.#resources = null;
    this.#abortController = null;

    return errors.length > 0
      ? new AggregateError(errors, "Game session resources could not all be disposed.")
      : null;
  }

  #toRuntimeError(error: unknown): GameRuntimeError {
    if (error instanceof GameRuntimeError) return error;
    return new GameRuntimeError(
      "runtime-failed",
      "The game session failed.",
      error instanceof Error ? { cause: error } : undefined,
    );
  }

  #throwIfDisposing(): void {
    if (this.#disposeRequested) {
      throw new GameRuntimeError("disposed", "The game session was disposed during initialization.");
    }
  }
}
