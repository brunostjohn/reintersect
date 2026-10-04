import { SvelteSet } from "svelte/reactivity";

export class DraftSelection {
  readonly #ids = new SvelteSet<string>();

  get selected(): ReadonlySet<string> {
    return this.#ids;
  }

  get size() {
    return this.#ids.size;
  }

  has = (id: string) => this.#ids.has(id);

  toggle = (id: string) => {
    if (this.#ids.has(id)) {
      this.#ids.delete(id);
      return;
    }

    this.#ids.add(id);
  };

  selectMany = (ids: Iterable<string>) => {
    for (const id of ids) this.#ids.add(id);
  };

  deselectMany = (ids: Iterable<string>) => {
    for (const id of ids) this.#ids.delete(id);
  };

  clear = () => {
    this.#ids.clear();
  };
}
