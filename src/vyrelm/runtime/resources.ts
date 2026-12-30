export type Cleanup = () => void | Promise<void>;
export type FrameCallback = (timestamp: number) => void;

interface CleanupEntry {
  cleanup: Cleanup;
  active: boolean;
}

export interface FrameScheduler {
  request(callback: FrameCallback): number;
  cancel(handle: number): void;
}

export class ResourceScopeDisposedError extends Error {
  constructor() {
    super("Cannot register a resource after its scope has been disposed.");
    this.name = "ResourceScopeDisposedError";
  }
}

export class AnimationFrameUnavailableError extends Error {
  constructor() {
    super("Animation frames are not supported in this browser.");
    this.name = "AnimationFrameUnavailableError";
  }
}

function browserFrameScheduler(): FrameScheduler {
  if (
    typeof globalThis.requestAnimationFrame !== "function" ||
    typeof globalThis.cancelAnimationFrame !== "function"
  ) {
    throw new AnimationFrameUnavailableError();
  }

  return {
    request: (callback) => globalThis.requestAnimationFrame(callback),
    cancel: (handle) => globalThis.cancelAnimationFrame(handle),
  };
}

export class ResourceScope {
  #cleanups: CleanupEntry[] = [];
  #disposed = false;
  #disposePromise: Promise<void> | undefined;

  get disposed(): boolean {
    return this.#disposed;
  }

  defer(cleanup: Cleanup): () => void {
    if (this.#disposed) throw new ResourceScopeDisposedError();

    const entry: CleanupEntry = { cleanup, active: true };
    this.#cleanups.push(entry);
    return () => {
      if (!entry.active || this.#disposed) return;
      entry.active = false;
      const index = this.#cleanups.indexOf(entry);
      if (index >= 0) this.#cleanups.splice(index, 1);
    };
  }

  listen(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): () => void {
    if (this.#disposed) throw new ResourceScopeDisposedError();

    target.addEventListener(type, listener, options);
    return this.defer(() => target.removeEventListener(type, listener, options));
  }

  createAnimationLoop(callback: FrameCallback, scheduler?: FrameScheduler): AnimationFrameLoop {
    if (this.#disposed) throw new ResourceScopeDisposedError();

    const loop = new AnimationFrameLoop(callback, scheduler ?? browserFrameScheduler());
    this.defer(() => loop.dispose());
    return loop;
  }

  dispose(): Promise<void> {
    if (this.#disposePromise) return this.#disposePromise;

    this.#disposed = true;
    const cleanups = this.#cleanups.splice(0).reverse();
    this.#disposePromise = (async () => {
      const errors: unknown[] = [];
      for (const entry of cleanups) {
        if (!entry.active) continue;
        try {
          await entry.cleanup();
        } catch (error) {
          errors.push(error);
        }
      }

      if (errors.length > 0) {
        throw new AggregateError(errors, "One or more game resources failed to clean up.");
      }
    })();

    return this.#disposePromise;
  }
}

export class AnimationFrameLoop {
  #callback: FrameCallback;
  #scheduler: FrameScheduler;
  #handle: number | undefined;
  #running = false;
  #disposed = false;

  constructor(
    callback: FrameCallback,
    scheduler: FrameScheduler,
  ) {
    this.#callback = callback;
    this.#scheduler = scheduler;
  }

  get running(): boolean {
    return this.#running;
  }

  start(): boolean {
    if (this.#disposed) throw new ResourceScopeDisposedError();
    if (this.#running) return false;

    this.#running = true;
    this.#schedule();
    return true;
  }

  stop(): void {
    if (!this.#running) return;
    this.#running = false;
    if (this.#handle !== undefined) this.#scheduler.cancel(this.#handle);
    this.#handle = undefined;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.stop();
    this.#disposed = true;
  }

  #schedule(): void {
    try {
      this.#handle = this.#scheduler.request((timestamp) => {
        this.#handle = undefined;
        if (!this.#running || this.#disposed) return;

        try {
          this.#callback(timestamp);
        } catch (error) {
          this.#running = false;
          throw error;
        }

        if (this.#running) this.#schedule();
      });
    } catch (error) {
      this.#running = false;
      this.#handle = undefined;
      throw error;
    }
  }
}
