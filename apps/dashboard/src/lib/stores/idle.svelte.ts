import { IsIdle } from "runed";
import { createContext } from "svelte";

const ACTIVITY_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
  "touchmove",
  "click",
  "focus",
] as const;

export class IdleStore {
  #thresholds = new Map<number, IsIdle>();
  #disposers = new Set<() => void>();

  constructor() {
    $effect.pre(() => () => {
      for (const dispose of this.#disposers) dispose();
      this.#disposers.clear();
      this.#thresholds.clear();
    });
  }

  track(timeout: number) {
    const existing = this.#thresholds.get(timeout);
    if (existing) return existing;

    const dispose = $effect.root(() => {
      this.#thresholds.set(
        timeout,
        new IsIdle({
          timeout,
          events: [...ACTIVITY_EVENTS],
          detectVisibilityChanges: true,
          trackLastActive: false,
        }),
      );
    });
    this.#disposers.add(dispose);

    const created = this.#thresholds.get(timeout);
    if (!created) throw new Error("Idle threshold was not initialized");

    return created;
  }
}

const [useIdleStore, setIdleStoreContext] = createContext<IdleStore>();

export const setIdleContext = () => setIdleStoreContext(new IdleStore());

export const useIsIdle = (timeout: number) => useIdleStore().track(timeout);
