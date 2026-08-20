import type { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { recordedScrollTo } from "@reintersect/virtual-svelte";

export const FOLLOW_TIME_CONSTANT_MS = 90;
export const FOLLOW_MIN_STEP_PX = 0.5;
const MAX_FRAME_MS = 50;

export interface EndGlideOptions {
  ledger: () => ScrollWriteLedger;
  allowed: () => boolean;
  schedule?: (step: () => void) => void;
  now?: () => number;
}

export class EndGlide {
  readonly #options: EndGlideOptions;
  #element: HTMLElement | null = null;
  #scheduled = false;
  #lastFrame = 0;

  constructor(options: EndGlideOptions) {
    this.#options = options;
  }

  get running() {
    return this.#element !== null;
  }

  start(element: HTMLElement) {
    this.#element = element;
    if (this.#scheduled) return;

    this.#lastFrame = this.#now();
    this.#advance();
  }

  stop() {
    this.#element = null;
  }

  #now() {
    return this.#options.now?.() ?? performance.now();
  }

  #advance() {
    const schedule =
      this.#options.schedule ??
      ((step: () => void) => {
        requestAnimationFrame(step);
      });

    this.#scheduled = true;
    schedule(() => {
      this.#scheduled = false;
      this.#step();
    });
  }

  #step() {
    const element = this.#element;
    if (element === null) return;

    if (!this.#options.allowed()) {
      this.stop();
      return;
    }

    const target = Math.max(0, element.scrollHeight - element.clientHeight);
    const offset = element.scrollTop;
    const now = this.#now();
    const elapsed = Math.min(now - this.#lastFrame, MAX_FRAME_MS);
    this.#lastFrame = now;

    const distance = target - offset;
    if (distance <= 0) {
      this.stop();
      return;
    }

    const step = Math.max(
      distance * (1 - Math.exp(-elapsed / FOLLOW_TIME_CONSTANT_MS)),
      FOLLOW_MIN_STEP_PX,
    );
    if (step >= distance) {
      this.stop();
      recordedScrollTo({ ledger: this.#options.ledger(), element, target });
      return;
    }

    recordedScrollTo({ ledger: this.#options.ledger(), element, target: offset + step });
    this.#advance();
  }
}
