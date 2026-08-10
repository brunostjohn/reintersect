import { untrack } from "svelte";

export class ContentStable<T> {
  #current: T;

  constructor(source: () => T) {
    const serialized = $derived(JSON.stringify(source()));

    this.#current = $derived.by(() => {
      void serialized;
      return untrack(source);
    });
  }

  get current() {
    return this.#current;
  }
}

export const useContentStable = <T>(source: () => T) => new ContentStable(source);
