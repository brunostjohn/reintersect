class TitleStore {
  #title = $state<string | null>(null);
  #clearTimeout: ReturnType<typeof setTimeout> | null = null;

  get title() {
    return this.#title;
  }

  set title(value: string | null) {
    if (this.#clearTimeout) {
      clearTimeout(this.#clearTimeout);
      this.#clearTimeout = null;
    }

    this.#title = value;
  }

  get hasTitle() {
    return this.#title !== null;
  }

  #clear() {
    this.#title = null;
  }

  clear() {
    if (this.#clearTimeout) {
      clearTimeout(this.#clearTimeout);
    }

    this.#clearTimeout = setTimeout(() => {
      this.#clear();
    }, 100);
  }
}

const titleStore = new TitleStore();

export const useTitleOverride = () => titleStore;

export const useTitle = (cb: (titleStore: TitleStore) => void) => {
  $effect(() => {
    cb(titleStore);
    return () => titleStore.clear();
  });
};
