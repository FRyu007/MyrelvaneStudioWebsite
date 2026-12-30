export type LifecycleState =
  | "idle"
  | "loading"
  | "ready"
  | "playing"
  | "paused"
  | "completed"
  | "error"
  | "disposed";

type LifecycleListener = (state: LifecycleState, previous: LifecycleState) => void;

const permittedTransitions: Readonly<Record<LifecycleState, readonly LifecycleState[]>> = {
  idle: ["loading", "error", "disposed"],
  loading: ["ready", "error", "disposed"],
  ready: ["loading", "playing", "completed", "error", "disposed"],
  playing: ["paused", "completed", "error", "disposed"],
  paused: ["playing", "completed", "error", "disposed"],
  completed: ["loading", "error", "disposed"],
  error: ["loading", "disposed"],
  disposed: [],
};

export class InvalidLifecycleTransitionError extends Error {
  constructor(from: LifecycleState, to: LifecycleState) {
    super(`Cannot transition game lifecycle from "${from}" to "${to}".`);
    this.name = "InvalidLifecycleTransitionError";
  }
}

export class GameLifecycleController {
  #state: LifecycleState = "idle";
  #listeners = new Set<LifecycleListener>();

  get state(): LifecycleState {
    return this.#state;
  }

  transition(next: LifecycleState): void {
    if (!permittedTransitions[this.#state].includes(next)) {
      throw new InvalidLifecycleTransitionError(this.#state, next);
    }

    const previous = this.#state;
    this.#state = next;
    for (const listener of this.#listeners) {
      try {
        listener(next, previous);
      } catch (error) {
        console.error("VYRELM lifecycle listener failed.", error);
      }
    }
  }

  beginLoading(): void {
    this.transition("loading");
  }

  markReady(): void {
    this.transition("ready");
  }

  start(): void {
    this.transition("playing");
  }

  pause(): void {
    this.transition("paused");
  }

  resume(): void {
    this.transition("playing");
  }

  complete(): void {
    this.transition("completed");
  }

  fail(): void {
    if (this.#state === "disposed" || this.#state === "error") return;
    this.transition("error");
  }

  dispose(): void {
    if (this.#state === "disposed") return;
    this.transition("disposed");
  }

  subscribe(listener: LifecycleListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
