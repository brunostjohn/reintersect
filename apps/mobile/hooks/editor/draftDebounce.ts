import { Duration } from "effect";

export interface DraftDebounceWindow {
  readonly idle: Duration.Duration;
  readonly maxWait?: Duration.Duration;
}

export const LOCAL_DRAFT_WINDOW: DraftDebounceWindow = { idle: Duration.millis(500) };

export const REMOTE_DRAFT_WINDOW: DraftDebounceWindow = {
  idle: Duration.millis(1500),
  maxWait: Duration.seconds(5),
};

export class DraftDebouncer {
  readonly #flush: () => void;
  readonly #window: DraftDebounceWindow;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #burstStartedAt: number | null = null;
  #dirty = false;

  constructor(flush: () => void, window = LOCAL_DRAFT_WINDOW) {
    this.#flush = flush;
    this.#window = window;
  }

  get dirty() {
    return this.#dirty;
  }

  markChanged() {
    const now = Date.now();
    const burstStartedAt = this.#burstStartedAt ?? now;
    const idle = Duration.toMillis(this.#window.idle);
    const untilMaxWait =
      this.#window.maxWait === undefined
        ? idle
        : burstStartedAt + Duration.toMillis(this.#window.maxWait) - now;

    this.#dirty = true;
    this.#burstStartedAt = burstStartedAt;
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flushNow(), Math.max(0, Math.min(idle, untilMaxWait)));
  }

  flushNow() {
    this.#clearTimer();
    if (!this.#dirty) return;

    this.#dirty = false;
    this.#flush();
  }

  discard() {
    this.#clearTimer();
    this.#dirty = false;
  }

  #clearTimer() {
    this.#burstStartedAt = null;
    if (this.#timer === null) return;

    clearTimeout(this.#timer);
    this.#timer = null;
  }
}
