import type { JSONContent } from "@tiptap/core";
import { Duration } from "effect";

export interface PendingDocument {
  toJSON: () => JSONContent;
}

const LOCAL_DRAFT_DEBOUNCE = Duration.millis(500);

export class DraftDebouncer {
  #flush: () => void;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #dirty = false;

  constructor(flush: () => void) {
    this.#flush = flush;
  }

  markChanged(): void {
    this.#dirty = true;
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flushNow(), Duration.toMillis(LOCAL_DRAFT_DEBOUNCE));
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
    if (this.#timer === null) return;

    clearTimeout(this.#timer);
    this.#timer = null;
  }
}
