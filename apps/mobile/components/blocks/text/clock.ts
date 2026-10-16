import { Duration } from "effect";

export const RELATIVE_TICK_MS = Duration.toMillis(Duration.seconds(30));

class RelativeClock {
  readonly #listeners = new Set<() => void>();
  #timer: ReturnType<typeof setInterval> | undefined;

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    this.#timer ??= setInterval(this.#tick, RELATIVE_TICK_MS);

    return () => {
      this.#listeners.delete(listener);

      if (this.#listeners.size > 0) return;

      clearInterval(this.#timer);
      this.#timer = undefined;
    };
  };

  readonly #tick = () => {
    for (const listener of this.#listeners) listener();
  };
}

export const relativeClock = new RelativeClock();
