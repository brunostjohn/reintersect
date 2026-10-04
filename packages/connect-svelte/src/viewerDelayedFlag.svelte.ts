export class DelayedFlag {
  #current = $state(false);

  constructor(active: () => boolean, delayMs: number) {
    $effect(() => {
      if (!active()) return;

      const timeout = setTimeout(() => {
        this.#current = true;
      }, delayMs);

      return () => {
        clearTimeout(timeout);
        this.#current = false;
      };
    });
  }

  get current() {
    return this.#current;
  }
}
