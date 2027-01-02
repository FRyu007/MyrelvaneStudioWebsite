import assert from "node:assert/strict";
import { test } from "node:test";
import { games } from "../../src/data/games.ts";
import { AudioManager } from "../../src/vyrelm/services/audio.ts";
import { NamespacedStorage, type StorageBackend } from "../../src/vyrelm/services/storage.ts";
import { SettingsManager } from "../../src/vyrelm/services/settings.ts";
import { PuzzleMusicPlayer, type MusicTimer } from "../../src/vyrelm/games/classic-block-puzzle/music.ts";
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

class FakeAudioParam {
  value = 0;

  setValueAtTime(value: number): void {
    this.value = value;
  }

  linearRampToValueAtTime(value: number): void {
    this.value = value;
  }

  exponentialRampToValueAtTime(value: number): void {
    this.value = value;
  }

  cancelScheduledValues(): void {}
}

class FakeGainNode {
  readonly gain = new FakeAudioParam();
  disconnected = false;

  connect(): void {}

  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeOscillatorNode {
  readonly frequency = new FakeAudioParam();
  readonly startTimes: number[] = [];
  readonly stopTimes: number[] = [];
  onended: (() => void) | null = null;
  type: OscillatorType = "sine";
  disconnected = false;

  connect(): void {}

  start(when = 0): void {
    this.startTimes.push(when);
  }

  stop(when = 0): void {
    this.stopTimes.push(when);
  }

  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeAudioContext extends EventTarget {
  state: AudioContextState = "suspended";
  currentTime = 0;
  readonly destination = {};
  readonly gains: FakeGainNode[] = [];
  readonly oscillators: FakeOscillatorNode[] = [];

  createGain(): FakeGainNode {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }

  createOscillator(): FakeOscillatorNode {
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  async resume(): Promise<void> {
    this.state = "running";
  }

  async close(): Promise<void> {
    this.state = "closed";
  }
}

class FakeMusicTimer implements MusicTimer {
  callback: (() => void) | null = null;
  starts = 0;
  stops = 0;
  intervalMs = 0;

  schedule(callback: () => void, intervalMs: number): () => void {
    this.starts += 1;
    this.intervalMs = intervalMs;
    this.callback = callback;
    return () => {
      if (this.callback === callback) this.callback = null;
      this.stops += 1;
    };
  }

  tick(): void {
    this.callback?.();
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

test("resource scope removes keyboard listeners when disposed", async () => {
  const scope = new ResourceScope();
  const target = new EventTarget();
  let calls = 0;
  scope.listen(target, "keydown", () => { calls += 1; });

  target.dispatchEvent(new Event("keydown"));
  await scope.dispose();
  target.dispatchEvent(new Event("keydown"));
  assert.equal(calls, 1);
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

test("music preferences persist independently from effects preferences", () => {
  const backend = new MemoryBackend();
  const settings = new SettingsManager(new NamespacedStorage(backend), false);
  settings.update({ musicEnabled: false, musicVolume: 0.32, effectsEnabled: true, effectsVolume: 0.61 });

  const restored = new SettingsManager(new NamespacedStorage(backend), false);
  assert.deepEqual(
    [restored.value.musicEnabled, restored.value.musicVolume, restored.value.effectsEnabled, restored.value.effectsVolume],
    [false, 0.32, true, 0.61],
  );
  restored.update({ musicEnabled: true });
  assert.equal(restored.value.effectsEnabled, true);
  restored.update({ effectsEnabled: false });
  assert.equal(restored.value.musicEnabled, true);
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
  settings.update({ masterEnabled: true, musicEnabled: false, effectsEnabled: true, effectsVolume: 0.6 });
  assert.deepEqual(gainValues.slice(-3), [0.8, 0, 0.6]);
  settings.update({ musicEnabled: true, musicVolume: 0.35, effectsEnabled: false });
  assert.deepEqual(gainValues.slice(-3), [0.8, 0.35, 0]);
  await audio.enableFromUserGesture(trustedEvent);
  assert.equal(contextCount, 1);

  await audio.dispose();
  await audio.dispose();
  assert.equal(audio.state, "disposed");
});

test("puzzle BGM is gesture-gated, loops once, pauses, resumes, and releases audio resources", async () => {
  const settings = new SettingsManager(new NamespacedStorage(new MemoryBackend()), false);
  const context = new FakeAudioContext();
  const audio = new AudioManager(settings, () => context as unknown as AudioContext);
  const timer = new FakeMusicTimer();
  let failures = 0;
  const music = new PuzzleMusicPlayer(audio, settings, timer, () => { failures += 1; });

  const syntheticEvent = new Event("click");
  assert.equal((await music.startFromGesture(syntheticEvent))?.state, "blocked");
  assert.equal(context.gains.length, 0);
  assert.equal(timer.starts, 0);

  const trustedEvent = new Event("click");
  Object.defineProperty(trustedEvent, "isTrusted", { value: true });
  assert.equal((await music.startFromGesture(trustedEvent))?.state, "ready");
  assert.equal(context.state, "running");
  assert.ok(context.gains.length > 3);
  assert.equal(context.oscillators.length > 0, true);
  assert.equal(timer.starts, 1);
  assert.equal(timer.intervalMs, 100);
  const firstVoiceCount = context.oscillators.length;

  music.resume();
  music.resume();
  await music.startFromGesture(trustedEvent);
  await music.startFromGesture(trustedEvent);
  timer.tick();
  assert.equal(timer.starts, 1);
  assert.equal(context.oscillators.length, firstVoiceCount);

  music.pause();
  assert.equal(timer.callback, null);
  assert.equal(context.oscillators.every((voice) => voice.stopTimes.length > 0), true);
  music.resume();
  assert.equal(timer.starts, 2);

  settings.update({ musicEnabled: false });
  assert.equal(timer.callback, null);
  assert.equal(settings.value.effectsEnabled, true);
  settings.update({ musicEnabled: true });
  assert.equal(timer.starts, 3);

  context.state = "suspended";
  context.dispatchEvent(new Event("statechange"));
  assert.equal(timer.callback, null);
  context.state = "running";
  context.dispatchEvent(new Event("statechange"));
  assert.equal(timer.starts, 4);
  assert.equal(timer.callback !== null, true);

  const trackGain = context.gains[3]!;
  music.dispose();
  assert.equal(timer.callback, null);
  assert.equal(trackGain.disconnected, true);
  assert.equal(context.oscillators.every((voice) => voice.disconnected), true);
  settings.update({ musicEnabled: false });
  assert.equal(timer.starts, 4);
  assert.equal(failures, 0);
  await audio.dispose();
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
