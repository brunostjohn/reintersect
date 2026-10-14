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

export type IdleTimeoutMs = 1000 | 5000 | 60_000 | 600_000;

const createThreshold = (timeout: IdleTimeoutMs) =>
  new IsIdle({
    timeout,
    events: [...ACTIVITY_EVENTS],
    detectVisibilityChanges: true,
    trackLastActive: false,
  });

export class IdleStore {
  readonly #thresholds: Record<IdleTimeoutMs, IsIdle> = {
    1000: createThreshold(1000),
    5000: createThreshold(5000),
    60000: createThreshold(60_000),
    600000: createThreshold(600_000),
  };

  track(timeout: IdleTimeoutMs) {
    return this.#thresholds[timeout];
  }
}

const [useIdleStore, setIdleStoreContext] = createContext<IdleStore>();

export const setIdleContext = () => setIdleStoreContext(new IdleStore());

export const useIsIdle = (timeout: IdleTimeoutMs) => useIdleStore().track(timeout);
