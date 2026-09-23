import type { TerminalSleepTimerOptions } from "./types.ts";

export const TERMINAL_BACKGROUND_SLEEP_MS = 5 * 60 * 1000;

export class TerminalSleepTimer {
  readonly #options: TerminalSleepTimerOptions;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #asleep = false;

  constructor(options: TerminalSleepTimerOptions) {
    this.#options = options;
  }

  update(engaged: boolean) {
    if (engaged) {
      this.#cancel();
      if (!this.#asleep) return;

      this.#asleep = false;
      this.#options.onWake();
      return;
    }

    if (this.#asleep || this.#timer !== undefined) return;

    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#asleep = true;
      this.#options.onSleep();
    }, this.#options.delayMs);
  }

  dispose() {
    this.#cancel();
  }

  #cancel() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }
}
