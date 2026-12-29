import type { GameId } from "../../data/games.ts";

export type StorageNamespace =
  | "settings"
  | `game:${GameId}:preferences`
  | `game:${GameId}:progress`;

export type GameStorageArea = "preferences" | "progress";

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type StorageWarningCode =
  | "storage-unavailable"
  | "read-failed"
  | "write-failed"
  | "quota-exceeded"
  | "remove-failed"
  | "invalid-json"
  | "invalid-envelope"
  | "unsupported-version"
  | "migration-missing"
  | "migration-failed"
  | "invalid-data";

export interface StorageWarning {
  code: StorageWarningCode;
  message: string;
}

export interface StorageResult<T> {
  value: T;
  persistent: boolean;
  warning?: StorageWarning;
}

export interface StorageReadOptions<T> {
  namespace: StorageNamespace;
  key: string;
  version: number;
  defaultValue: T;
  validate(value: unknown): value is T;
  migrations?: Readonly<Record<number, (value: unknown) => unknown>>;
}

export interface StorageWriteOptions<T> {
  namespace: StorageNamespace;
  key: string;
  version: number;
  value: T;
}

interface VersionedEnvelope {
  version: number;
  data: unknown;
}

const warningMessages: Readonly<Record<StorageWarningCode, string>> = {
  "storage-unavailable": "This browser will keep changes for this tab only.",
  "read-failed": "Saved preferences could not be read; changes will stay in memory.",
  "write-failed": "Preferences could not be saved; changes will stay in memory.",
  "quota-exceeded": "Browser storage is full; changes will stay in memory.",
  "remove-failed": "Saved preferences could not be removed from this browser.",
  "invalid-json": "Saved data was malformed; defaults are being used.",
  "invalid-envelope": "Saved data had an unsupported format; defaults are being used.",
  "unsupported-version": "Saved data uses a newer format; defaults are being used.",
  "migration-missing": "Saved data could not be upgraded; defaults are being used.",
  "migration-failed": "Saved data could not be upgraded; defaults are being used.",
  "invalid-data": "Saved data did not pass validation; defaults are being used.",
};

function warning(code: StorageWarningCode): StorageWarning {
  return { code, message: warningMessages[code] };
}

function getBrowserStorage(): StorageBackend | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isEnvelope(value: unknown): value is VersionedEnvelope {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "version" in value &&
    typeof value.version === "number" &&
    Number.isInteger(value.version) &&
    "data" in value
  );
}

function isQuotaError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("name" in error)) return false;
  return error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED";
}

export class NamespacedStorage {
  #backend: StorageBackend | null;
  #memory = new Map<string, string>();
  #warning: StorageWarning | undefined;

  constructor(backend: StorageBackend | null = getBrowserStorage()) {
    this.#backend = backend;
    if (!backend) this.#warning = warning("storage-unavailable");
  }

  get persistent(): boolean {
    return this.#backend !== null;
  }

  read<T>(options: StorageReadOptions<T>): StorageResult<T> {
    this.#validateVersion(options.version);
    const storageKey = this.#key(options.namespace, options.key);
    let raw: string | null;

    if (this.#backend) {
      try {
        raw = this.#backend.getItem(storageKey);
      } catch {
        this.#backend = null;
        this.#warning = warning("read-failed");
        raw = this.#memory.get(storageKey) ?? null;
      }
    } else {
      raw = this.#memory.get(storageKey) ?? null;
    }

    if (raw === null) return this.#result(options.defaultValue);

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return this.#result(options.defaultValue, warning("invalid-json"));
    }

    if (!isEnvelope(parsed)) {
      return this.#result(options.defaultValue, warning("invalid-envelope"));
    }
    if (parsed.version > options.version) {
      return this.#result(options.defaultValue, warning("unsupported-version"));
    }

    let version = parsed.version;
    let data = parsed.data;
    while (version < options.version) {
      const migrate = options.migrations?.[version];
      if (!migrate) {
        return this.#result(options.defaultValue, warning("migration-missing"));
      }
      try {
        data = migrate(data);
      } catch {
        return this.#result(options.defaultValue, warning("migration-failed"));
      }
      version += 1;
    }

    if (!options.validate(data)) {
      return this.#result(options.defaultValue, warning("invalid-data"));
    }

    if (parsed.version !== options.version) {
      const migrated = this.write({
        namespace: options.namespace,
        key: options.key,
        version: options.version,
        value: data,
      });
      return { ...migrated, value: data };
    }

    return this.#result(data);
  }

  write<T>(options: StorageWriteOptions<T>): StorageResult<T> {
    this.#validateVersion(options.version);
    const storageKey = this.#key(options.namespace, options.key);
    const serialized = JSON.stringify({ version: options.version, data: options.value });
    if (serialized === undefined || !isEnvelope(JSON.parse(serialized))) {
      throw new TypeError("Storage value could not be serialized as versioned data.");
    }

    if (this.#backend) {
      try {
        this.#backend.setItem(storageKey, serialized);
        return this.#result(options.value);
      } catch (error) {
        this.#backend = null;
        this.#warning = warning(isQuotaError(error) ? "quota-exceeded" : "write-failed");
      }
    }

    this.#memory.set(storageKey, serialized);
    return this.#result(options.value);
  }

  remove(namespace: StorageNamespace, key: string): StorageResult<undefined> {
    const storageKey = this.#key(namespace, key);
    this.#memory.delete(storageKey);

    if (this.#backend) {
      try {
        this.#backend.removeItem(storageKey);
      } catch {
        this.#backend = null;
        this.#warning = warning("remove-failed");
      }
    }

    return this.#result(undefined);
  }

  #key(namespace: StorageNamespace, key: string): string {
    if (!key.trim()) throw new TypeError("Storage keys must not be empty.");
    return `vyrelm:${namespace}:${key}`;
  }

  #validateVersion(version: number): void {
    if (!Number.isInteger(version) || version < 1) {
      throw new RangeError("Storage schema versions must be positive integers.");
    }
  }

  #result<T>(value: T, issue?: StorageWarning): StorageResult<T> {
    const resultWarning = issue ?? this.#warning;
    return {
      value,
      persistent: this.#backend !== null,
      ...(resultWarning ? { warning: resultWarning } : {}),
    };
  }
}

export interface ScopedGameStorage {
  read<T>(
    area: GameStorageArea,
    key: string,
    options: Omit<StorageReadOptions<T>, "namespace" | "key">,
  ): StorageResult<T>;
  write<T>(area: GameStorageArea, key: string, version: number, value: T): StorageResult<T>;
  remove(area: GameStorageArea, key: string): StorageResult<undefined>;
}

export function createGameStorage(storage: NamespacedStorage, gameId: GameId): ScopedGameStorage {
  const namespace = (area: GameStorageArea): StorageNamespace => `game:${gameId}:${area}`;

  return {
    read: (area, key, options) =>
      storage.read({ ...options, namespace: namespace(area), key }),
    write: (area, key, version, value) =>
      storage.write({ namespace: namespace(area), key, version, value }),
    remove: (area, key) => storage.remove(namespace(area), key),
  };
}
