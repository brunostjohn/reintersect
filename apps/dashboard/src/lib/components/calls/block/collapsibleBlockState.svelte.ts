import { untrack } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

const COLLAPSE_ANIMATION_MS = 250;

const manualOpenByKey = new SvelteMap<string, boolean>();

const expandedKeys = new SvelteSet<string>();

interface CollapsibleBlockInputs {
  key: string;
  autoOpen: boolean;
}

export class CollapsibleBlockState {
  readonly #inputs: () => CollapsibleBlockInputs;
  #mounted = $state(false);
  #animating = $state(false);
  #animated = $state(false);
  #lastOpen: boolean;

  readonly #open = $derived.by(() => {
    const { key, autoOpen } = this.#inputs();

    return manualOpenByKey.get(key) ?? autoOpen;
  });

  constructor(inputs: () => CollapsibleBlockInputs) {
    this.#inputs = inputs;
    this.#lastOpen = untrack(() => this.#open);
    this.#mounted = this.#lastOpen;

    $effect(() => {
      const isOpen = this.#open;

      if (isOpen === this.#lastOpen) return;

      this.#lastOpen = isOpen;
      this.#animated = true;
      this.#animating = true;
      if (isOpen) this.#mounted = true;

      const timer = setTimeout(() => {
        this.#animating = false;
        if (!isOpen) this.#mounted = false;
      }, COLLAPSE_ANIMATION_MS);

      return () => clearTimeout(timer);
    });
  }

  get open() {
    return this.#open;
  }

  get mounted() {
    return this.#mounted;
  }

  get animating() {
    return this.#animating;
  }

  get animated() {
    return this.#animated;
  }

  get expanded() {
    return expandedKeys.has(this.#inputs().key);
  }

  toggle = (next: boolean) => {
    manualOpenByKey.set(this.#inputs().key, next);
  };

  expand = () => {
    expandedKeys.add(this.#inputs().key);
  };
}

export const useCollapsibleBlockState = (inputs: () => CollapsibleBlockInputs) =>
  new CollapsibleBlockState(inputs);

export const openCollapsibleBlock = (key: string) => {
  manualOpenByKey.set(key, true);
};

export const expandCollapsibleBlock = (key: string) => {
  expandedKeys.add(key);
};
