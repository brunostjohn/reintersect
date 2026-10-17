import { useSyncExternalStore } from "react";

class SearchFieldFocusStore {
  #focused = false;
  #listeners = new Set<() => void>();

  read = () => this.#focused;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  set = (focused: boolean) => {
    if (focused === this.#focused) return;
    this.#focused = focused;
    for (const listener of this.#listeners) listener();
  };
}

const store = new SearchFieldFocusStore();

export const noteSearchFieldFocus = store.set;

export const useSearchFieldFocused = () => useSyncExternalStore(store.subscribe, store.read);
