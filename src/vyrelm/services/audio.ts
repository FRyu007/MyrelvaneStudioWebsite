import type { SettingsManager, SharedSettings } from "./settings.ts";

export type AudioChannel = "music" | "effects";
export type AudioInitializationState = "uninitialized" | "ready" | "unavailable" | "blocked" | "disposed";

export type AudioIssueCode = "gesture-required" | "unsupported" | "initialization-failed" | "resume-failed" | "disposed";

export interface AudioIssue {
  code: AudioIssueCode;
  message: string;
}

export type AudioInitializationResult =
  | { state: "ready"; context: AudioContext }
  | { state: "unavailable" | "blocked" | "disposed"; issue: AudioIssue };

export type AudioContextFactory = () => AudioContext | null;

const audioMessages: Readonly<Record<AudioIssueCode, string>> = {
  "gesture-required": "Tap or press a key to enable audio.",
  unsupported: "Audio is not supported in this browser.",
  "initialization-failed": "Audio could not be initialized.",
  "resume-failed": "Audio is temporarily unavailable.",
  disposed: "Audio has been turned off for this session.",
};

function isAllowedGesture(event: Event): boolean {
  return (
    event.isTrusted &&
    ["click", "pointerup", "touchend", "keydown"].includes(event.type)
  );
}

function browserAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const browserWindow = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  const Constructor = typeof AudioContext === "undefined"
    ? browserWindow.webkitAudioContext
    : AudioContext;
  return Constructor ? new Constructor() : null;
}

export class AudioManager {
  #settings: SettingsManager;
  #createContext: AudioContextFactory;
  #context: AudioContext | null = null;
  #master: GainNode | null = null;
  #music: GainNode | null = null;
  #effects: GainNode | null = null;
  #state: AudioInitializationState = "uninitialized";
  #disposed = false;
  #unsubscribeSettings: () => void;

  constructor(
    settings: SettingsManager,
    createContext: AudioContextFactory = browserAudioContext,
  ) {
    this.#settings = settings;
    this.#createContext = createContext;
    this.#unsubscribeSettings = settings.subscribe((next) => this.#applySettings(next));
  }

  get state(): AudioInitializationState {
    return this.#state;
  }

  get available(): boolean {
    return this.#context !== null && this.#context.state !== "closed";
  }

  get context(): AudioContext | null {
    return this.available ? this.#context : null;
  }

  async enableFromUserGesture(event: Event): Promise<AudioInitializationResult> {
    if (this.#disposed) return this.#issue("disposed", "disposed");
    if (!isAllowedGesture(event)) return this.#issue("blocked", "gesture-required");

    let unownedContext: AudioContext | null = null;
    try {
      if (!this.#context) {
        const context = this.#createContext();
        if (!context) return this.#issue("unavailable", "unsupported");
        unownedContext = context;
        const master = context.createGain();
        const music = context.createGain();
        const effects = context.createGain();
        music.connect(master);
        effects.connect(master);
        master.connect(context.destination);
        this.#context = context;
        this.#master = master;
        this.#music = music;
        this.#effects = effects;
        unownedContext = null;
        this.#applySettings(this.#settings.value);
      }

      if (this.#context.state === "suspended") {
        try {
          await this.#context.resume();
        } catch {
          return this.#issue("blocked", "resume-failed");
        }
      }
      if (this.#context.state === "closed") return this.#issue("unavailable", "resume-failed");

      this.#state = "ready";
      return { state: "ready", context: this.#context };
    } catch {
      if (unownedContext && unownedContext.state !== "closed") {
        try {
          await unownedContext.close();
        } catch {}
      }
      this.#state = "unavailable";
      return this.#issue("unavailable", "initialization-failed");
    }
  }

  connect(source: AudioNode, channel: AudioChannel): void {
    const destination = channel === "music" ? this.#music : this.#effects;
    if (!this.available || !destination) {
      throw new Error("Audio must be enabled by a user gesture before connecting game audio.");
    }
    source.connect(destination);
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#unsubscribeSettings();

    const context = this.#context;
    this.#context = null;
    this.#master = null;
    this.#music = null;
    this.#effects = null;
    this.#state = "disposed";

    if (context && context.state !== "closed") {
      try {
        await context.close();
      } catch {}
    }
  }

  #applySettings(settings: Readonly<SharedSettings>): void {
    if (!this.#context || !this.#master || !this.#music || !this.#effects) return;
    const now = this.#context.currentTime;
    this.#master.gain.setValueAtTime(settings.masterEnabled ? settings.masterVolume : 0, now);
    this.#music.gain.setValueAtTime(settings.musicEnabled ? settings.musicVolume : 0, now);
    this.#effects.gain.setValueAtTime(settings.effectsEnabled ? settings.effectsVolume : 0, now);
  }

  #issue(
    state: "unavailable" | "blocked" | "disposed",
    code: AudioIssueCode,
  ): AudioInitializationResult {
    this.#state = state;
    return { state, issue: { code, message: audioMessages[code] } };
  }
}
