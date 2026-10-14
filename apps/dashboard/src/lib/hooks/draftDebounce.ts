import type { JSONContent } from "@tiptap/core";
import { Duration } from "effect";

export interface PendingDocument {
  toJSON: () => JSONContent;
}

export interface DraftDebounceWindow {
  readonly idle: Duration.Duration;
  readonly maxWait?: Duration.Duration;
}

const LOCAL_DRAFT_WINDOW: DraftDebounceWindow = { idle: Duration.millis(500) };

export class DraftDebouncer {
  #flush: () => void;
  #window: DraftDebounceWindow;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #burstStartedAt: number | null = null;
  #dirty = false;

  constructor(flush: () => void, window: DraftDebounceWindow = LOCAL_DRAFT_WINDOW) {
    this.#flush = flush;
    this.#window = window;
  }

  get dirty(): boolean {
    return this.#dirty;
  }

  markChanged(): void {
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

  flushNow(): void {
    this.#clearTimer();
    if (!this.#dirty) return;

    this.#dirty = false;
    this.#flush();
  }

  discard(): void {
    this.#clearTimer();
    this.#dirty = false;
  }

  #clearTimer(): void {
    this.#burstStartedAt = null;
    if (this.#timer === null) return;

    clearTimeout(this.#timer);
    this.#timer = null;
  }
}
