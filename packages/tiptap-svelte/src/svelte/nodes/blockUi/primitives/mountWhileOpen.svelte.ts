import type { BlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";

export class MountWhileOpen {
  readonly #live: BlockUiLive | undefined;
  #open = $derived.by(() => {
    void this.#live?.current;

    return false;
  });
  #closing = $derived.by(() => {
    void this.#live?.current;

    return false;
  });

  constructor(live?: BlockUiLive) {
    this.#live = live;
  }

  get open() {
    return this.#open;
  }

  set open(next: boolean) {
    if (this.#open && !next) this.#closing = true;

    this.#open = next;
  }

  get mounted() {
    return this.#open || this.#closing;
  }

  readonly settled = (open: boolean) => {
    if (!open) this.#closing = false;
  };
}
