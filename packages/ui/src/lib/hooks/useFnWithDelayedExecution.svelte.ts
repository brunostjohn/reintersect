import type { Duration } from "effect";
import { TimeoutStore } from "#lib/hooks/useTimeout.svelte.js";

export interface UseFnWithDelayedExecutionOptions {
  /**
   * How long after `run` to wait before invoking `executeDelayed`.
   *
   * Reactive — changing it while a delayed execution is pending restarts the countdown with
   * the new duration.
   */
  time: Duration.Duration;
  /** Invoked synchronously every time `run` is called. */
  execute: () => void;
  /** Invoked once `time` has elapsed since the most recent `run`. */
  executeDelayed: () => void;
}

export class FnWithDelayedExecutionStore {
  #getOptions: () => UseFnWithDelayedExecutionOptions;
  #timeout: TimeoutStore;

  constructor(options: () => UseFnWithDelayedExecutionOptions) {
    this.#getOptions = options;
    this.#timeout = new TimeoutStore(() => ({
      time: options().time,
      execute: () => options().executeDelayed(),
    }));
  }

  /** Whether a delayed execution is pending. */
  get isPending(): boolean {
    return this.#timeout.isActive;
  }

  /**
   * Invokes `execute` immediately and arms the delayed execution. Calling again while a
   * delayed execution is pending resets the countdown.
   */
  run = () => {
    this.#getOptions().execute();
    this.#timeout.restart();
  };

  /** Cancels the pending delayed execution without firing it. */
  stop = () => {
    this.#timeout.stop();
  };

  /** Fires `executeDelayed` immediately and cancels the pending delayed execution. */
  trigger = () => {
    this.#timeout.trigger();
  };
}

export const useFnWithDelayedExecution = (options: () => UseFnWithDelayedExecutionOptions) =>
  new FnWithDelayedExecutionStore(options);
