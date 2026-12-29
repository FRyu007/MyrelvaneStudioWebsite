import { games, type GameId } from "../../data/games.ts";
import { GameRuntimeError } from "./errors.ts";
import type { GameModule, GameModuleLoader } from "./game-contract.ts";

function isGameId(value: string): value is GameId {
  return games.some((game) => game.slug === value);
}

export interface GameRegistration {
  readonly id: GameId;
  readonly implemented: boolean;
  readonly playable: boolean;
}

export type CatalogGame = (typeof games)[number];

export class GameRegistry {
  #loaders = new Map<GameId, GameModuleLoader>();
  #playable = new Set<GameId>();

  getCatalogEntry(id: string): CatalogGame {
    if (!isGameId(id)) throw new GameRuntimeError("unknown-game", `Unknown game "${id}".`);
    const game = games.find((entry) => entry.slug === id);
    if (!game) throw new GameRuntimeError("unknown-game", `Unknown game "${id}".`);
    return game;
  }

  register(id: GameId, loader: GameModuleLoader, playable = false): () => void {
    if (!isGameId(id)) throw new GameRuntimeError("unknown-game", `Unknown game "${id}".`);
    if (this.#loaders.has(id)) throw new Error(`A game module is already registered for "${id}".`);

    this.#loaders.set(id, loader);
    if (playable) this.#playable.add(id);

    return () => {
      if (this.#loaders.get(id) !== loader) return;
      this.#loaders.delete(id);
      this.#playable.delete(id);
    };
  }

  getRegistration(id: string): GameRegistration {
    const game = this.getCatalogEntry(id);

    return {
      id: game.slug,
      implemented: this.#loaders.has(game.slug),
      playable: this.#playable.has(game.slug),
    };
  }

  isImplemented(id: string): boolean {
    return this.getRegistration(id).implemented;
  }

  isPlayable(id: string): boolean {
    return this.getRegistration(id).playable;
  }

  async load(id: string): Promise<GameModule> {
    const registration = this.getRegistration(id);
    if (!registration.implemented) {
      throw new GameRuntimeError(
        "game-not-implemented",
        `Game "${id}" has no registered module.`,
      );
    }
    if (!registration.playable) {
      throw new GameRuntimeError("game-not-playable", `Game "${id}" is not marked playable.`);
    }

    const loader = this.#loaders.get(registration.id);
    if (!loader) {
      throw new GameRuntimeError("game-not-implemented", `Game "${id}" has no registered module.`);
    }

    try {
      const module = await loader();
      if (!module.default || typeof module.default.initialize !== "function") {
        throw new TypeError("The game module does not export a valid default implementation.");
      }
      return module.default;
    } catch (cause) {
      if (cause instanceof GameRuntimeError) throw cause;
      throw new GameRuntimeError(
        "module-load-failed",
        `Game "${id}" failed to load.`,
        { cause },
      );
    }
  }
}

export const gameRegistry = new GameRegistry();
