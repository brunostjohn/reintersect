export const COLLAPSE_SETTLE_MS = 250;

export class CollapseMount {
  readonly #open: () => boolean;
  #lingering = $state(false);

  constructor(open: () => boolean) {
    this.#open = open;

    $effect(() => {
      if (open()) {
        this.#lingering = true;
        return;
      }

      const timer = setTimeout(() => {
        this.#lingering = false;
      }, COLLAPSE_SETTLE_MS);

      return () => clearTimeout(timer);
    });
  }

  get mounted() {
    return this.#open() || this.#lingering;
  }
}
