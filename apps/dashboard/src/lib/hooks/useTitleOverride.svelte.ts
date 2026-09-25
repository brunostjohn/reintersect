const MAX_TITLE_LENGTH = 100;
// i18n-ignore: product-name suffix that mirrors the page-title messages when a long title is clamped
const TITLE_SUFFIX = " | Reintersect";

const clampTitle = (value: string) =>
  value.length <= MAX_TITLE_LENGTH
    ? value
    : `${value.slice(0, MAX_TITLE_LENGTH - TITLE_SUFFIX.length - 1).trimEnd()}…${TITLE_SUFFIX}`;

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

    this.#title = value === null ? null : clampTitle(value);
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
