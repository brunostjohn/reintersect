const RECAP_HIGHLIGHT_MS = 2500;

export class RecapHighlight {
  #key = $state<string | null>(null);
  #timer: ReturnType<typeof setTimeout> | undefined;

  get key() {
    return this.#key;
  }

  show(key: string) {
    clearTimeout(this.#timer);
    this.#key = key;
    this.#timer = setTimeout(() => this.clear(), RECAP_HIGHLIGHT_MS);
  }

  clear() {
    clearTimeout(this.#timer);
    this.#key = null;
  }
}
