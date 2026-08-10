import { createContext } from "svelte";
import { on } from "svelte/events";

const ACTIVITY_EVENTS = ["keypress", "mousemove", "touchmove", "click", "scroll"] as const;

interface IdleThreshold {
  readonly timeout: number;
  idle: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

export class IdleStore {
  #thresholds = new Map<number, IdleThreshold>();
  #lastActivityAt = Date.now();

  constructor() {
    $effect(() => {
      const handleActivity = () => this.#onActivity();
      const teardown = ACTIVITY_EVENTS.map((event) =>
        on(window, event, handleActivity, { passive: true }),
      );

      return () => {
        for (const off of teardown) off();
        for (const threshold of this.#thresholds.values()) {
          clearTimeout(threshold.timer);
          threshold.timer = undefined;
        }
      };
    });
  }

  #onActivity() {
    this.#lastActivityAt = Date.now();

    for (const threshold of this.#thresholds.values()) {
      if (threshold.idle) threshold.idle = false;
      this.#arm(threshold);
    }
  }

  #arm(threshold: IdleThreshold) {
    if (threshold.timer !== undefined) return;

    threshold.timer = setTimeout(() => this.#settle(threshold), threshold.timeout);
  }

  #settle(threshold: IdleThreshold) {
    const quietFor = Date.now() - this.#lastActivityAt;

    if (quietFor < threshold.timeout) {
      threshold.timer = setTimeout(() => this.#settle(threshold), threshold.timeout - quietFor);
      return;
    }

    threshold.timer = undefined;
    threshold.idle = true;
  }

  #threshold(timeout: number) {
    const existing = this.#thresholds.get(timeout);
    if (existing) return existing;

    const created = $state<IdleThreshold>({ timeout, idle: false, timer: undefined });
    this.#thresholds.set(timeout, created);
    this.#arm(created);

    return created;
  }

  track(timeout: number) {
    const threshold = this.#threshold(timeout);

    return {
      get current() {
        return threshold.idle;
      },
    };
  }
}

const [useIdleStore, setIdleStoreContext] = createContext<IdleStore>();

export const setIdleContext = () => setIdleStoreContext(new IdleStore());

export const useIsIdle = (timeout: number) => useIdleStore().track(timeout);
