import { onMount } from "svelte";

export class Mounted {
  #current = $state(false);

  constructor() {
    onMount(() => {
      const frame = requestAnimationFrame(() => {
        this.#current = true;
      });

      return () => cancelAnimationFrame(frame);
    });
  }

  get current() {
    return this.#current;
  }
}
