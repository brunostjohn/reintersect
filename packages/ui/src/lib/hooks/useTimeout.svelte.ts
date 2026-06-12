import { Duration } from "effect";

/** setTimeout/setInterval delays wrap to a negative int32 above this and fire immediately. */
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

export interface UseTimeoutOptions {
  /**
   * How long to wait before firing `execute`.
   *
   * Reactive — changing it while the timeout is active restarts the countdown with the new
   * duration. An infinite duration keeps the timeout armed but never fires.
   */
  time: Duration.Duration;
  /** Invoked once the timeout fires. Always reads the latest options value. */
  execute: () => void;
  /** Arms the timeout immediately on creation. Evaluated once. Defaults to `false`. */
  autoStart?: boolean;
}

export class TimeoutStore {
  #getOptions: () => UseTimeoutOptions;
  #timeMs: number;
  #isActive = $state(false);
  #epoch = $state(0);
  #timeout: ReturnType<typeof setTimeout> | undefined;

  constructor(options: () => UseTimeoutOptions) {
    this.#getOptions = options;
    this.#timeMs = $derived(Duration.toMillis(this.#getOptions().time));
    this.#isActive = options().autoStart ?? false;

    $effect(() => {
      if (!this.#isActive) return;

      // `restart` bumps #epoch so this effect re-arms even when already active.
      this.#epoch;

      if (!Number.isFinite(this.#timeMs)) return;

      this.#timeout = setTimeout(
        () => {
          this.#timeout = undefined;
          this.#isActive = false;
          this.#getOptions().execute();
        },
        Math.min(this.#timeMs, MAX_TIMER_DELAY_MS),
      );

      return () => this.#clearTimeout();
    });
  }

  // stop/trigger clear imperatively as well: while an ancestor block is outroing, effects
  // are paused (INERT) and the $effect cleanup would not run until the outro completes.
  #clearTimeout = () => {
    if (this.#timeout !== undefined) {
      clearTimeout(this.#timeout);
      this.#timeout = undefined;
    }
  };

  /** Whether the timeout is currently armed. */
  get isActive(): boolean {
    return this.#isActive;
  }

  /** Arms the timeout. No-op when already active — use `restart` to reset the countdown. */
  start = () => {
    this.#isActive = true;
  };

  /** Cancels the pending timeout without firing `execute`. */
  stop = () => {
    this.#clearTimeout();
    this.#isActive = false;
  };

  /** Arms the timeout, resetting the countdown to the full duration if already active. */
  restart = () => {
    this.#epoch++;
    this.#isActive = true;
  };

  /** Fires `execute` immediately and cancels the pending timeout. */
  trigger = () => {
    this.#clearTimeout();
    this.#isActive = false;
    this.#getOptions().execute();
  };
}

export const useTimeout = (options: () => UseTimeoutOptions) => new TimeoutStore(options);
