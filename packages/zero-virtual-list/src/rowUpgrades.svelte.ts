import { getContext, setContext } from "svelte";

const ROW_UPGRADES_CONTEXT_KEY = "zero-virtual-row-upgrades";
const UPGRADES_PER_FRAME = 8;

export class RowUpgrades {
  #ready: () => boolean;
  #queue = new Set<() => void>();
  #frame = 0;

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
    const granted = [...this.#queue].slice(0, UPGRADES_PER_FRAME);
    for (const upgrade of granted) {
      this.#queue.delete(upgrade);
      upgrade();
    }
    this.#scheduleDrain();
  };
}

export const provideRowUpgrades = (ready: () => boolean) =>
  setContext(ROW_UPGRADES_CONTEXT_KEY, new RowUpgrades(ready));

export const useRowUpgrades = () => getContext<RowUpgrades | undefined>(ROW_UPGRADES_CONTEXT_KEY);
