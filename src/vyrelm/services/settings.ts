import { NamespacedStorage, type StorageResult } from "./storage.ts";

export interface SharedSettings {
  masterEnabled: boolean;
  musicEnabled: boolean;
  effectsEnabled: boolean;
  masterVolume: number;
  musicVolume: number;
  effectsVolume: number;
  reducedMotion: boolean;
}

export const SETTINGS_VERSION = 1;

export const DEFAULT_SETTINGS: Readonly<SharedSettings> = Object.freeze({
  masterEnabled: true,
  musicEnabled: true,
  effectsEnabled: true,
  masterVolume: 0.8,
  musicVolume: 0.7,
  effectsVolume: 0.8,
  reducedMotion: false,
});

export interface SettingsUpdateResult {
  settings: SharedSettings;
  persistent: boolean;
  warning?: StorageResult<unknown>["warning"];
}

type SettingsListener = (settings: Readonly<SharedSettings>) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function systemPrefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function volume(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

export function normalizeSettings(value: unknown, reducedMotionDefault = systemPrefersReducedMotion()): SharedSettings {
  const source = isRecord(value) ? value : {};
  return {
    masterEnabled: typeof source.masterEnabled === "boolean" ? source.masterEnabled : DEFAULT_SETTINGS.masterEnabled,
    musicEnabled: typeof source.musicEnabled === "boolean" ? source.musicEnabled : DEFAULT_SETTINGS.musicEnabled,
    effectsEnabled: typeof source.effectsEnabled === "boolean" ? source.effectsEnabled : DEFAULT_SETTINGS.effectsEnabled,
    masterVolume: volume(source.masterVolume, DEFAULT_SETTINGS.masterVolume),
    musicVolume: volume(source.musicVolume, DEFAULT_SETTINGS.musicVolume),
    effectsVolume: volume(source.effectsVolume, DEFAULT_SETTINGS.effectsVolume),
    reducedMotion: typeof source.reducedMotion === "boolean" ? source.reducedMotion : reducedMotionDefault,
  };
}

export class SettingsManager {
  #storage: NamespacedStorage;
  #settings: SharedSettings;
  #listeners = new Set<SettingsListener>();
  #lastStorageResult: StorageResult<unknown>;

  constructor(
    storage: NamespacedStorage,
    reducedMotionDefault = systemPrefersReducedMotion(),
  ) {
    this.#storage = storage;
    this.#lastStorageResult = storage.read({
      namespace: "settings",
      key: "shared",
      version: SETTINGS_VERSION,
      defaultValue: {},
      validate: isRecord,
      migrations: {
        0: (previous) => ({
          ...(isRecord(previous) ? previous : {}),
          effectsEnabled: isRecord(previous) && typeof previous.effectsEnabled === "boolean"
            ? previous.effectsEnabled
            : true,
        }),
      },
    });
    this.#settings = normalizeSettings(this.#lastStorageResult.value, reducedMotionDefault);
  }

  get value(): Readonly<SharedSettings> {
    return { ...this.#settings };
  }

  get persistent(): boolean {
    return this.#lastStorageResult.persistent;
  }

  get warning(): StorageResult<unknown>["warning"] {
    return this.#lastStorageResult.warning;
  }

  update(patch: Partial<SharedSettings>): SettingsUpdateResult {
    this.#settings = normalizeSettings({ ...this.#settings, ...patch });
    this.#lastStorageResult = this.#storage.write({
      namespace: "settings",
      key: "shared",
      version: SETTINGS_VERSION,
      value: this.#settings,
    });

    const snapshot = this.value;
    for (const listener of this.#listeners) listener(snapshot);

    return {
      settings: snapshot,
      persistent: this.#lastStorageResult.persistent,
      warning: this.#lastStorageResult.warning,
    };
  }

  subscribe(listener: SettingsListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
