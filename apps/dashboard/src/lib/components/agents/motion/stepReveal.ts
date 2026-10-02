export class StepReveal {
  readonly #seen = new Set<string>();
  #revealFirstList: boolean;

  constructor(revealFirstList: boolean) {
    this.#revealFirstList = revealFirstList;
  }

  listMounted(keys: Iterable<string>) {
    if (this.#revealFirstList) {
      this.#revealFirstList = false;
      return;
    }

    for (const key of keys) this.#seen.add(key);
  }

  isNew(key: string) {
    if (this.#seen.has(key)) return false;

    this.#seen.add(key);
    return true;
  }
}
