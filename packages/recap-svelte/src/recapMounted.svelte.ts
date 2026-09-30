import { onMount } from "svelte";
import { readThenWrite } from "./recapFrame";

export class RecapMounted {
  #current = $state(false);

  constructor() {
    onMount(() =>
      readThenWrite(() => () => {
        this.#current = true;
      }),
    );
  }

  get current() {
    return this.#current;
  }
}
