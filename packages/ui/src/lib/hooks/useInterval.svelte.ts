import { Duration } from "effect";
import { untrack } from "svelte";

/** setTimeout/setInterval delays wrap to a negative int32 above this and fire immediately. */
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

export interface UseIntervalOptions {
  /**
   * How long to wait between invocations of `execute`.
   *
   * Reactive — changing it while the interval is active restarts the cadence with the new
   * duration (and refires `execute` when `fireImmediately` is set). An infinite duration
   * keeps the interval active but never ticks.
   */
  time: Duration.Duration;
  /** Invoked on every tick. Always reads the latest options value. */
  execute: () => void;
  /** Starts the interval immediately on creation. Evaluated once. Defaults to `false`. */
  autoStart?: boolean;
  /**
   * Also invokes `execute` as soon as the interval is (re)armed, not just after the first
   * `time` elapses. Defaults to `false`.
   */
  fireImmediately?: boolean;
}

export class IntervalStore {
  #getOptions: () => UseIntervalOptions;
  #timeMs: number;
  #isActive = $state(false);
  #epoch = $state(0);
  #interval: ReturnType<typeof setInterval> | undefined;

  constructor(options: () => UseIntervalOptions) {
    this.#getOptions = options;
    this.#timeMs = $derived(Duration.toMillis(this.#getOptions().time));
    this.#isActive = options().autoStart ?? false;

    $effect(() => {
      if (!this.#isActive) return;

      // `restart` bumps #epoch so this effect re-arms even when already active.
      this.#epoch;

      if (!Number.isFinite(this.#timeMs)) return;

      // Untracked so reactive reads inside `execute` don't restart the interval.
      untrack(() => {
        if (this.#getOptions().fireImmediately) {
          try {
            this.#getOptions().execute();
          } catch (error) {
            // A throw here aborts the effect before setInterval is armed; without this the
            // store would report active with nothing ticking and start() unable to recover.
            this.#isActive = false;
            throw error;
          }
        }
      });

      this.#interval = setInterval(
        () => {
          this.#getOptions().execute();
        },
        Math.min(this.#timeMs, MAX_TIMER_DELAY_MS),
      );

      return () => this.#clearInterval();
    });
  }

  // stop clears imperatively as well: while an ancestor block is outroing, effects are
  // paused (INERT) and the $effect cleanup would not run until the outro completes.
  #clearInterval = () => {
    if (this.#interval !== undefined) {
      clearInterval(this.#interval);
      this.#interval = undefined;
    }
  };

  /** Whether the interval is currently running. */
  get isActive(): boolean {
    return this.#isActive;
  }

  /** Starts the interval. No-op when already active — use `restart` to reset the cadence. */
  start = () => {
    this.#isActive = true;
  };

  /** Stops the interval. */
  stop = () => {
    this.#clearInterval();
    this.#isActive = false;
  };

  /** Starts the interval, resetting the cadence to the full duration if already active. */
  restart = () => {
    this.#epoch++;
    this.#isActive = true;
  };

  /** Fires `execute` immediately without stopping or resetting the cadence. */
  trigger = () => {
    this.#getOptions().execute();
  };
}

export const useInterval = (options: () => UseIntervalOptions) => new IntervalStore(options);
