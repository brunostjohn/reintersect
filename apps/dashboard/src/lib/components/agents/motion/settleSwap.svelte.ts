import { untrack } from "svelte";
import { SETTLE_SWAP_MS } from "./easing";

class SettleSwap {
  #settling = $state(false);
  #wasActive = false;

  constructor(getActive: () => boolean) {
    this.#wasActive = untrack(getActive);

    $effect.pre(() => {
      const active = getActive();

      untrack(() => {
        if (this.#wasActive && !active) this.#settling = true;
        if (active) this.#settling = false;

        this.#wasActive = active;
      });
    });

    $effect(() => {
      if (!this.#settling) return;

      const timer = setTimeout(() => (this.#settling = false), SETTLE_SWAP_MS);

      return () => clearTimeout(timer);
    });
  }

  get settling() {
    return this.#settling;
  }
}

export const useSettleSwap = (getActive: () => boolean) => new SettleSwap(getActive);
