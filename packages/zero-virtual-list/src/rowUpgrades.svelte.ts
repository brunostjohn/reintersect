import { flushSync, getContext, setContext } from "svelte";

const ROW_UPGRADES_CONTEXT_KEY = "zero-virtual-row-upgrades";
const UPGRADES_PER_FRAME = 8;
const MIN_UPGRADES_PER_FRAME = 3;
const UPGRADE_FRAME_BUDGET_MS = 4;

export class RowUpgrades {
  #ready: () => boolean;
  #queue = new Set<() => void>();
  #frame = 0;
  #grant = MIN_UPGRADES_PER_FRAME;

  constructor(ready: () => boolean) {
    this.#ready = ready;

    $effect(() => {
      if (!ready()) return;
      this.#scheduleDrain();
    });

    $effect(() => () => cancelAnimationFrame(this.#frame));
  }

  request(upgrade: () => void) {
    this.#queue.add(upgrade);
    this.#scheduleDrain();
    return () => {
      this.#queue.delete(upgrade);
    };
  }

  #scheduleDrain() {
    if (this.#frame !== 0 || this.#queue.size === 0) return;
    this.#frame = requestAnimationFrame(this.#drain);
  }

  #drain = () => {
    this.#frame = 0;
    if (!this.#ready()) return;

    const started = performance.now();
    const granted = [...this.#queue].slice(0, this.#grant);
    for (const upgrade of granted) {
      this.#queue.delete(upgrade);
      upgrade();
    }
    flushSync();
    this.#grant = this.#nextGrant(performance.now() - started);
    this.#scheduleDrain();
  };

  #nextGrant(spentMs: number) {
    if (this.#queue.size === 0) return MIN_UPGRADES_PER_FRAME;
    if (spentMs > UPGRADE_FRAME_BUDGET_MS) {
      return Math.max(MIN_UPGRADES_PER_FRAME, Math.floor(this.#grant / 2));
    }

    return Math.min(UPGRADES_PER_FRAME, this.#grant * 2);
  }
}

export const provideRowUpgrades = (ready: () => boolean) =>
  setContext(ROW_UPGRADES_CONTEXT_KEY, new RowUpgrades(ready));

export const useRowUpgrades = () => getContext<RowUpgrades | undefined>(ROW_UPGRADES_CONTEXT_KEY);
