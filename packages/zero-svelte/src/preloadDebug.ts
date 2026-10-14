export const PRELOAD_DEBUG_GLOBAL = "__reintersectPreloads";

export const PRELOAD_DEBUG_STORAGE_KEY = "reintersect:preload-debug";

export interface PreloadDebugSnapshot {
  readonly active: number;
  readonly inFlight: number;
  readonly peakInFlight: number;
  readonly started: number;
  readonly completed: number;
  readonly cancelled: number;
}

export interface PreloadDebugHandle {
  readonly complete: () => void;
  readonly cleanup: () => void;
}

const loggingEnabled = () => {
  try {
    return globalThis.localStorage?.getItem(PRELOAD_DEBUG_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

export class PreloadDebugCounter {
  #active = 0;
  #inFlight = 0;
  #peakInFlight = 0;
  #started = 0;
  #completed = 0;
  #cancelled = 0;

  get snapshot(): PreloadDebugSnapshot {
    return {
      active: this.#active,
      inFlight: this.#inFlight,
      peakInFlight: this.#peakInFlight,
      started: this.#started,
      completed: this.#completed,
      cancelled: this.#cancelled,
    };
  }

  reset = () => {
    this.#peakInFlight = this.#inFlight;
    this.#started = 0;
    this.#completed = 0;
    this.#cancelled = 0;
  };

  #log = (event: string, name: string) => {
    if (!loggingEnabled()) return;

    // biome-ignore lint/suspicious/noConsole: the dev-only preload trace is opted into from the browser console
    console.debug(`[preload] ${event} ${name}`, this.snapshot);
  };

  track = (name: string): PreloadDebugHandle => {
    const state = { pending: true, live: true };
    this.#active += 1;
    this.#inFlight += 1;
    this.#started += 1;
    this.#peakInFlight = Math.max(this.#peakInFlight, this.#inFlight);
    this.#log("start", name);

    return {
      complete: () => {
        if (!state.pending) return;

        state.pending = false;
        this.#inFlight -= 1;
        this.#completed += 1;
        this.#log("complete", name);
      },
      cleanup: () => {
        if (!state.live) return;

        const cancelled = state.pending;
        state.live = false;
        state.pending = false;
        this.#active -= 1;
        this.#inFlight -= cancelled ? 1 : 0;
        this.#cancelled += cancelled ? 1 : 0;
        this.#log(cancelled ? "cancel" : "release", name);
      },
    };
  };
}

const installed: { counter: PreloadDebugCounter | undefined } = { counter: undefined };

export const preloadDebugCounter = () => {
  if (installed.counter !== undefined) return installed.counter;

  const counter = new PreloadDebugCounter();
  installed.counter = counter;
  Object.defineProperty(globalThis, PRELOAD_DEBUG_GLOBAL, {
    configurable: true,
    value: {
      get counts() {
        return counter.snapshot;
      },
      reset: counter.reset,
    },
  });

  return counter;
};
