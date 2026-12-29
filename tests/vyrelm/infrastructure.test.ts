import assert from "node:assert/strict";
import { test } from "node:test";
import { games } from "../../src/data/games.ts";
import { AudioManager } from "../../src/vyrelm/services/audio.ts";
import { NamespacedStorage, type StorageBackend } from "../../src/vyrelm/services/storage.ts";
import { SettingsManager } from "../../src/vyrelm/services/settings.ts";
import { GameRuntimeError } from "../../src/vyrelm/runtime/errors.ts";
import { GameHost } from "../../src/vyrelm/runtime/host.ts";
import type { GameModule } from "../../src/vyrelm/runtime/game-contract.ts";
import { GameLifecycleController, InvalidLifecycleTransitionError } from "../../src/vyrelm/runtime/lifecycle.ts";
import { GameRegistry } from "../../src/vyrelm/runtime/registry.ts";
import { ResourceScope } from "../../src/vyrelm/runtime/resources.ts";

class MemoryBackend implements StorageBackend {
  #values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.#values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#values.set(key, value);
  }

  removeItem(key: string): void {
    this.#values.delete(key);
  }
}

test("lifecycle permits expected transitions and rejects invalid ones", () => {
  const lifecycle = new GameLifecycleController();
  const seen: string[] = [];
  lifecycle.subscribe((state) => seen.push(state));

  lifecycle.beginLoading();
  lifecycle.markReady();
  lifecycle.start();
  lifecycle.pause();
  lifecycle.resume();
  lifecycle.complete();
  lifecycle.dispose();

  assert.equal(lifecycle.state, "disposed");
  assert.deepEqual(seen, ["loading", "ready", "playing", "paused", "playing", "completed", "disposed"]);
  assert.throws(() => lifecycle.start(), InvalidLifecycleTransitionError);
  lifecycle.dispose();
});

test("resource scope runs cleanups once in reverse order, including duplicate callbacks", async () => {
  const scope = new ResourceScope();
  const sequence: number[] = [];
  const repeated = () => { sequence.push(1); };
  scope.defer(() => { sequence.push(0); });
  const unregisterFirst = scope.defer(repeated);
  scope.defer(repeated);
  unregisterFirst();

  await scope.dispose();
  await scope.dispose();
  assert.deepEqual(sequence, [1, 0]);

  const pendingSequence: string[] = [];
  const pendingScope = new ResourceScope();
  let unregisterPending = () => {};
  pendingScope.defer(() => { pendingSequence.push("pending"); });
  unregisterPending = pendingScope.defer(() => { pendingSequence.push("first"); });
  const disposal = pendingScope.dispose();
  unregisterPending();
  await disposal;
  assert.deepEqual(pendingSequence, ["first", "pending"]);
});

test("registry preserves catalog IDs and does not load unimplemented or non-playable games", async () => {
  const registry = new GameRegistry();
  let loadCount = 0;

  assert.deepEqual(games.map((game) => registry.getRegistration(game.slug).id), games.map((game) => game.slug));
  assert.equal(registry.getCatalogEntry("classic-block-puzzle").title, "Classic Block Puzzle");
  assert.equal(registry.isImplemented("classic-block-puzzle"), false);
  await assert.rejects(registry.load("classic-block-puzzle"), (error: unknown) =>
    error instanceof GameRuntimeError && error.code === "game-not-implemented");

  registry.register("classic-block-puzzle", async () => {
    loadCount += 1;
    return { default: { initialize() {} } };
  });
  assert.equal(registry.isImplemented("classic-block-puzzle"), true);
  assert.equal(registry.isPlayable("classic-block-puzzle"), false);
  await assert.rejects(registry.load("classic-block-puzzle"), (error: unknown) =>
    error instanceof GameRuntimeError && error.code === "game-not-playable");
  assert.equal(loadCount, 0);

  const unregister = registry.register("video-poker", async () => {
    loadCount += 1;
    return { default: { initialize() {} } };
  }, true);
  const module = await registry.load("video-poker");
  assert.equal(typeof module.initialize, "function");
  assert.equal(loadCount, 1);
  unregister();
  assert.equal(registry.isImplemented("video-poker"), false);
});

test("storage supplies defaults, validates data, migrates versions and falls back to memory", () => {
  const backend = new MemoryBackend();
  const storage = new NamespacedStorage(backend);
  backend.setItem("vyrelm:settings:shared", JSON.stringify({ version: 1, data: { enabled: true } }));

  const options = {
    namespace: "settings" as const,
    key: "shared",
    version: 2,
    defaultValue: { enabled: false, sound: true },
    validate: (value: unknown): value is { enabled: boolean; sound: boolean } =>
      typeof value === "object" &&
      value !== null &&
      "enabled" in value &&
      typeof value.enabled === "boolean" &&
      "sound" in value &&
      typeof value.sound === "boolean",
    migrations: { 1: (old: unknown) => ({ ...(old as { enabled: boolean }), sound: true }) },
  };

  assert.deepEqual(storage.read(options).value, { enabled: true, sound: true });
  assert.equal(JSON.parse(backend.getItem("vyrelm:settings:shared")!).version, 2);

  backend.setItem("vyrelm:settings:shared", "{broken");
  assert.equal(storage.read(options).warning?.code, "invalid-json");
  assert.deepEqual(storage.read(options).value, options.defaultValue);

  const unavailable = new NamespacedStorage(null);
  const firstWrite = unavailable.write({
    namespace: "settings",
    key: "enabled",
    version: 1,
    value: true,
  });
  assert.equal(firstWrite.persistent, false);
  assert.equal(unavailable.read({
    namespace: "settings",
    key: "enabled",
    version: 1,
    defaultValue: false,
    validate: (value): value is boolean => typeof value === "boolean",
  }).value, true);
});

test("storage handles quota errors with a clear warning and in-memory value", () => {
  const quotaBackend: StorageBackend = {
    getItem: () => null,
    setItem: () => {
      throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
    },
    removeItem: () => {},
  };
  const storage = new NamespacedStorage(quotaBackend);
  const result = storage.write({
    namespace: "settings",
    key: "volume",
    version: 1,
    value: 0.5,
  });

  assert.equal(result.warning?.code, "quota-exceeded");
  assert.equal(result.persistent, false);
  assert.equal(storage.read({
    namespace: "settings",
    key: "volume",
    version: 1,
    defaultValue: 0,
    validate: (value): value is number => typeof value === "number",
  }).value, 0.5);
  assert.throws(() => storage.write({
    namespace: "settings",
    key: "undefined",
    version: 1,
    value: undefined,
  }), TypeError);
});

test("settings normalize booleans and clamp volume values", () => {
  const settings = new SettingsManager(new NamespacedStorage(new MemoryBackend()), false);
  const result = settings.update({
    masterVolume: 4,
    musicVolume: -2,
    effectsVolume: Number.NaN,
    musicEnabled: false,
  });

  assert.equal(result.settings.masterVolume, 1);
  assert.equal(result.settings.musicVolume, 0);
  assert.equal(result.settings.effectsVolume, 0.8);
  assert.equal(result.settings.musicEnabled, false);
  assert.equal(settings.value.reducedMotion, false);
});

test("audio manager waits for a trusted user gesture and initializes only once", async () => {
  const settings = new SettingsManager(new NamespacedStorage(new MemoryBackend()), false);
  let contextCount = 0;
  const gainValues: number[] = [];
  const mockContext = {
    state: "suspended",
    currentTime: 0,
    destination: {},
    createGain: () => ({
      gain: { setValueAtTime(value: number) { gainValues.push(value); } },
      connect() {},
    }),
    resume: async function () {
      this.state = "running";
    },
    close: async function () {
      this.state = "closed";
    },
  };
  const audio = new AudioManager(settings, () => {
    contextCount += 1;
    return mockContext as unknown as AudioContext;
  });
  assert.equal(contextCount, 0);

  const syntheticEvent = new Event("click");
  const blocked = await audio.enableFromUserGesture(syntheticEvent);
  assert.equal(blocked.state, "blocked");
  assert.equal(contextCount, 0);

  const trustedEvent = new Event("pointerup");
  Object.defineProperty(trustedEvent, "isTrusted", { value: true });
  const enabled = await audio.enableFromUserGesture(trustedEvent);
  assert.equal(enabled.state, "ready");
  assert.equal(contextCount, 1);
  assert.deepEqual(gainValues, [0.8, 0.7, 0.8]);
  settings.update({ masterEnabled: false, musicVolume: 0.2, effectsEnabled: false });
  assert.deepEqual(gainValues.slice(-3), [0, 0.2, 0]);
  await audio.enableFromUserGesture(trustedEvent);
  assert.equal(contextCount, 1);

  await audio.dispose();
  await audio.dispose();
  assert.equal(audio.state, "disposed");
});

test("game host initializes lazily, handles visibility, recovers, and disposes resources", async () => {
  const registry = new GameRegistry();
  let initializeCount = 0;
  let moduleDisposeCount = 0;
  let resourceDisposeCount = 0;
  let context: Parameters<GameModule["initialize"]>[0] | undefined;

  const module: GameModule = {
    initialize(nextContext) {
      context = nextContext;
      initializeCount += 1;
      nextContext.resources.defer(() => { resourceDisposeCount += 1; });
    },
    dispose() {
      moduleDisposeCount += 1;
    },
  };
  registry.register("classic-block-puzzle", async () => ({ default: module }), true);

  const visibilityDocument = new EventTarget() as EventTarget & {
    visibilityState: DocumentVisibilityState;
  };
  visibilityDocument.visibilityState = "visible";
  const container = { ownerDocument: visibilityDocument } as HTMLElement;
  const storage = new NamespacedStorage(new MemoryBackend());
  const settings = new SettingsManager(storage, false);
  const audio = new AudioManager(settings, () => null);
  const host = new GameHost({
    gameId: "classic-block-puzzle",
    container,
    storage,
    settings,
    audio,
    registry,
  });

  assert.equal(host.state, "idle");
  await host.initialize();
  assert.equal(host.state, "ready");
  assert.equal(initializeCount, 1);
  await host.start();
  visibilityDocument.visibilityState = "hidden";
  visibilityDocument.dispatchEvent(new Event("visibilitychange"));
  assert.equal(host.state, "paused");
  visibilityDocument.visibilityState = "visible";
  visibilityDocument.dispatchEvent(new Event("visibilitychange"));
  assert.equal(host.state, "playing");

  context?.lifecycle.complete();
  assert.equal(host.state, "completed");
  await host.end();
  await host.initialize();
  assert.equal(initializeCount, 2);
  assert.equal(moduleDisposeCount, 1);
  assert.equal(resourceDisposeCount, 1);
  await host.dispose();
  await host.dispose();
  assert.equal(host.state, "disposed");
  assert.equal(moduleDisposeCount, 2);
  assert.equal(resourceDisposeCount, 2);
  await audio.dispose();
});

test("disposing during initialization aborts and waits before cleaning the module", async () => {
  const registry = new GameRegistry();
  let markStarted = () => {};
  let releaseInitialization = () => {};
  let initializationSignal: AbortSignal | undefined;
  let disposeCount = 0;
  let cleanupCount = 0;
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  const initializationGate = new Promise<void>((resolve) => { releaseInitialization = resolve; });

  registry.register("classic-block-puzzle", async () => ({
    default: {
      initialize(context) {
        initializationSignal = context.signal;
        context.resources.defer(() => { cleanupCount += 1; });
        markStarted();
        return initializationGate;
      },
      dispose() {
        disposeCount += 1;
      },
    },
  }), true);

  const storage = new NamespacedStorage(new MemoryBackend());
  const settings = new SettingsManager(storage, false);
  const host = new GameHost({
    gameId: "classic-block-puzzle",
    container: { ownerDocument: new EventTarget() } as HTMLElement,
    storage,
    settings,
    audio: new AudioManager(settings, () => null),
    registry,
  });

  const initialization = host.initialize();
  await started;
  const disposal = host.dispose();
  assert.equal(initializationSignal?.aborted, true);
  releaseInitialization();

  await assert.rejects(initialization, (error: unknown) =>
    error instanceof GameRuntimeError && error.code === "disposed");
  await disposal;
  assert.equal(host.state, "disposed");
  assert.equal(disposeCount, 1);
  assert.equal(cleanupCount, 1);
});
