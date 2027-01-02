import type { GameAudioApi } from "../../runtime/game-contract.ts";
import type { AudioInitializationResult } from "../../services/audio.ts";
import type { SettingsManager } from "../../services/settings.ts";

const BPM = 84;
const BEAT_SECONDS = 60 / BPM;
const SCHEDULER_INTERVAL_MS = 100;
const LOOKAHEAD_SECONDS = 0.28;
const LOOP_STEPS = 16;
const MELODY: readonly (number | null)[] = [
  72, null, 76, 79, null, 76, 74, null,
  69, null, 72, 76, null, 74, 71, null,
];
const CHORDS: readonly (readonly [number, number, number, number])[] = [
  [60, 64, 67, 71],
  [57, 60, 64, 67],
  [53, 57, 60, 64],
  [55, 59, 62, 64],
];

export interface MusicTimer {
  schedule(callback: () => void, intervalMs: number): () => void;
}

const browserTimer: MusicTimer = {
  schedule(callback, intervalMs) {
    const handle = globalThis.setInterval(callback, intervalMs);
    return () => globalThis.clearInterval(handle);
  },
};

function midiFrequency(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

export class PuzzleMusicPlayer {
  #audio: GameAudioApi;
  #settings: SettingsManager;
  #timer: MusicTimer;
  #onError: (error: unknown) => void;
  #cancelSchedule: (() => void) | null = null;
  #context: AudioContext | null = null;
  #trackGain: GainNode | null = null;
  #gainValue = 0.0001;
  #gainRamp: { readonly from: number; readonly to: number; readonly start: number; readonly end: number } | null = null;
  #voices = new Map<OscillatorNode, GainNode>();
  #nextStepAt = 0;
  #step = 0;
  #wanted = false;
  #active = false;
  #disposed = false;
  #unsubscribeSettings: () => void;
  #stateChangeListener = () => this.#handleContextState();

  constructor(
    audio: GameAudioApi,
    settings: SettingsManager,
    timer: MusicTimer = browserTimer,
    onError: (error: unknown) => void = () => {},
  ) {
    this.#audio = audio;
    this.#settings = settings;
    this.#timer = timer;
    this.#onError = onError;
    this.#unsubscribeSettings = settings.subscribe((next) => {
      if (!next.musicEnabled) {
        this.#halt(this.#context?.state === "running");
      } else {
        this.#startIfReady();
      }
    });
  }

  async startFromGesture(event: Event, active = true): Promise<AudioInitializationResult | null> {
    if (this.#disposed) return null;
    const result = await this.#audio.enableFromUserGesture(event);
    if (this.#disposed || result.state !== "ready") return result;
    this.#attachContext(result.context);
    this.#wanted = true;
    this.#active = active;
    this.#startIfReady();
    return result;
  }

  startIfAudioReady(): void {
    if (this.#disposed) return;
    const context = this.#audio.context;
    if (!context) return;
    this.#attachContext(context);
    this.#wanted = true;
    this.#active = true;
    this.#startIfReady();
  }

  resume(): void {
    if (this.#disposed || !this.#wanted) return;
    this.#active = true;
    this.#startIfReady();
  }

  pause(): void {
    if (this.#disposed) return;
    this.#active = false;
    this.#halt(this.#context?.state === "running");
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#wanted = false;
    this.#active = false;
    this.#unsubscribeSettings();
    this.#halt(false);
    for (const [voice, envelope] of this.#voices) {
      voice.disconnect();
      envelope.disconnect();
    }
    this.#voices.clear();
    this.#context?.removeEventListener("statechange", this.#stateChangeListener);
    this.#context = null;
    this.#trackGain?.disconnect();
    this.#trackGain = null;
  }

  #attachContext(context: AudioContext): void {
    if (this.#context === context && this.#trackGain) return;
    const trackGain = context.createGain();
    try {
      trackGain.gain.setValueAtTime(0.0001, context.currentTime);
      this.#audio.connect(trackGain, "music");
    } catch (error) {
      trackGain.disconnect();
      throw error;
    }
    this.#context?.removeEventListener("statechange", this.#stateChangeListener);
    this.#trackGain?.disconnect();
    this.#context = context;
    this.#trackGain = trackGain;
    this.#gainValue = 0.0001;
    this.#gainRamp = null;
    this.#nextStepAt = context.currentTime + 0.05;
    this.#step = 0;
    context.addEventListener("statechange", this.#stateChangeListener);
  }

  #handleContextState(): void {
    if (this.#context?.state === "running") {
      this.#startIfReady();
    } else {
      this.#halt(false);
    }
  }

  #startIfReady(): void {
    const context = this.#context;
    const trackGain = this.#trackGain;
    if (this.#disposed || !this.#wanted || !this.#active ||
        !this.#settings.value.musicEnabled || !context || !trackGain ||
        context.state !== "running" || this.#cancelSchedule) return;

    try {
      const now = context.currentTime;
      if (this.#nextStepAt < now + 0.04) {
        const skipped = Math.ceil((now + 0.04 - this.#nextStepAt) / BEAT_SECONDS);
        this.#nextStepAt += skipped * BEAT_SECONDS;
        this.#step = (this.#step + skipped) % LOOP_STEPS;
      }
      this.#rampGain(1, 0.24);
      this.#scheduleAhead();
      this.#cancelSchedule = this.#timer.schedule(() => {
        try {
          this.#scheduleAhead();
        } catch (error) {
          this.#halt(false);
          this.#onError(error);
        }
      }, SCHEDULER_INTERVAL_MS);
    } catch (error) {
      this.#halt(false);
      this.#onError(error);
    }
  }

  #scheduleAhead(): void {
    const context = this.#context;
    if (!context || context.state !== "running" || !this.#active || this.#disposed) return;
    const earliest = context.currentTime + 0.04;
    if (this.#nextStepAt < earliest) {
      const skipped = Math.ceil((earliest - this.#nextStepAt) / BEAT_SECONDS);
      this.#nextStepAt += skipped * BEAT_SECONDS;
      this.#step = (this.#step + skipped) % LOOP_STEPS;
    }
    const horizon = context.currentTime + LOOKAHEAD_SECONDS;
    let scheduled = 0;
    while (this.#nextStepAt < horizon && scheduled < LOOP_STEPS) {
      this.#scheduleStep(this.#step, this.#nextStepAt);
      this.#step = (this.#step + 1) % LOOP_STEPS;
      this.#nextStepAt += BEAT_SECONDS;
      scheduled += 1;
    }
  }

  #rampGain(target: number, duration: number): void {
    const context = this.#context;
    const trackGain = this.#trackGain;
    if (!context || !trackGain) return;
    const now = context.currentTime;
    const from = this.#gainRamp
      ? now >= this.#gainRamp.end
        ? this.#gainRamp.to
        : this.#gainRamp.from +
          (this.#gainRamp.to - this.#gainRamp.from) *
          ((now - this.#gainRamp.start) / (this.#gainRamp.end - this.#gainRamp.start))
      : this.#gainValue;
    const end = now + duration;
    const parameter = trackGain.gain;
    parameter.cancelScheduledValues(now);
    parameter.setValueAtTime(from, now);
    parameter.linearRampToValueAtTime(target, end);
    this.#gainValue = target;
    this.#gainRamp = { from, to: target, start: now, end };
  }

  #setGain(value: number): void {
    const context = this.#context;
    const trackGain = this.#trackGain;
    if (!context || !trackGain) return;
    trackGain.gain.cancelScheduledValues(context.currentTime);
    trackGain.gain.setValueAtTime(value, context.currentTime);
    this.#gainValue = value;
    this.#gainRamp = null;
  }

  #scheduleStep(step: number, when: number): void {
    const context = this.#context;
    const trackGain = this.#trackGain;
    if (!context || !trackGain) return;
    const chord = CHORDS[Math.floor(step / 4)];
    const beatInBar = step % 4;

    if (beatInBar === 0) {
      for (const [index, note] of chord!.entries()) {
        this.#scheduleNote(note, when, BEAT_SECONDS * 3.2, 0.012, index === 1 ? "triangle" : "sine", 0.28, 0.55);
      }
    }
    if (beatInBar === 0 || beatInBar === 2) {
      this.#scheduleNote(chord![0] - 24, when, BEAT_SECONDS * 0.65, 0.028, "sine", 0.012, 0.12);
    }
    const melodyNote = MELODY[step];
    if (melodyNote !== null && melodyNote !== undefined) {
      this.#scheduleNote(melodyNote, when, BEAT_SECONDS * 0.58, 0.016, "triangle", 0.025, 0.2);
    }
    if (beatInBar === 2) {
      this.#scheduleNote(84, when, 0.035, 0.0035, "sine", 0.002, 0.035);
    }
  }

  #scheduleNote(
    note: number,
    when: number,
    sustain: number,
    peak: number,
    wave: OscillatorType,
    attack: number,
    release: number,
  ): void {
    const context = this.#context;
    const trackGain = this.#trackGain;
    if (!context || !trackGain) return;
    const oscillator = context.createOscillator();
    let envelope: GainNode | null = null;
    try {
      envelope = context.createGain();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(midiFrequency(note), when);
      envelope.gain.setValueAtTime(0.0001, when);
      envelope.gain.linearRampToValueAtTime(peak, when + attack);
      envelope.gain.setValueAtTime(peak, when + sustain);
      envelope.gain.exponentialRampToValueAtTime(0.0001, when + sustain + release);
      oscillator.connect(envelope);
      envelope.connect(trackGain);
      this.#voices.set(oscillator, envelope);
      oscillator.onended = () => {
        this.#voices.delete(oscillator);
        oscillator.disconnect();
        envelope?.disconnect();
      };
      oscillator.start(when);
      oscillator.stop(when + sustain + release + 0.01);
    } catch (error) {
      this.#voices.delete(oscillator);
      oscillator.onended = null;
      try {
        oscillator.stop();
      } catch {}
      oscillator.disconnect();
      envelope?.disconnect();
      throw error;
    }
  }

  #halt(fade: boolean): void {
    this.#cancelSchedule?.();
    this.#cancelSchedule = null;
    const context = this.#context;
    const now = context?.currentTime ?? 0;
    const fadeEnd = now + (fade ? 0.18 : 0);
    if (fade) this.#rampGain(0.0001, 0.18);
    else this.#setGain(0.0001);
    for (const [voice, envelope] of this.#voices) {
      try {
        voice.stop(fadeEnd);
      } catch {
        this.#voices.delete(voice);
        voice.disconnect();
        envelope.disconnect();
      }
    }
  }
}
