import { useSyncExternalStore } from "react";

export interface PaneStore<T> {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => T;
  readonly set: (next: T) => void;
}

export const createPaneStore = <T>(initial: T): PaneStore<T> => {
  const state = { value: initial };
  const listeners = new Set<() => void>();

  return {
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => state.value,
    set: (next) => {
      if (Object.is(next, state.value)) return;

      state.value = next;
      for (const listener of listeners) listener();
    },
  };
};

export const usePaneStore = <T>(store: PaneStore<T>) =>
  useSyncExternalStore(store.subscribe, store.snapshot);
