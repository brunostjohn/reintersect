class TitleStore {
  #title = $state<string | null>(null);

  get title() {
    return this.#title;
  }

  set title(value: string | null) {
    this.#title = value;
  }

  get hasTitle() {
    return this.#title !== null;
  }

  clear() {
    this.#title = null;
  }
}

const titleStore = new TitleStore();

export const useTitleOverride = () => titleStore;
