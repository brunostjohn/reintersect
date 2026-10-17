import { Duration } from "effect";

export const AWAY_IDLE_TIMEOUT = Duration.minutes(10);

const AWAY_IDLE_TIMEOUT_MS = Duration.toMillis(AWAY_IDLE_TIMEOUT);

export class AwayTimer {
  #away = false;
  #lastActivityAt = Date.now();
  #onChange: () => void;
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(onChange: () => void) {
    this.#onChange = onChange;
    this.#schedule(AWAY_IDLE_TIMEOUT_MS);
  }

  get away() {
    return this.#away;
  }

  markActivity() {
    this.#lastActivityAt = Date.now();
    if (!this.#away) return;

    this.#away = false;
    this.#schedule(AWAY_IDLE_TIMEOUT_MS);
    this.#onChange();
  }

  dispose() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    this.#away = false;
  }

  #schedule(delay: number) {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(this.#check, delay);
  }

  #check = () => {
    this.#timer = null;
    const remaining = AWAY_IDLE_TIMEOUT_MS - (Date.now() - this.#lastActivityAt);
    if (remaining > 0) {
      this.#schedule(remaining);
      return;
    }

    this.#away = true;
    this.#onChange();
  };
}
