import type { ActivityLastAction } from "./types";
import { useSyncExternalStore } from "react";

type Listener = () => void;

const listeners = new Set<Listener>();

const store: { last: ActivityLastAction | null } = { last: null };

const emit = () => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => store.last;

export const rememberActivityAction = (last: ActivityLastAction) => {
  store.last = last;
  emit();
};

export const takeActivityAction = () => {
  const { last } = store;

  store.last = null;
  emit();

  return last;
};

export const useLastActivityAction = (memberId: string) => {
  const last = useSyncExternalStore(subscribe, snapshot, snapshot);

  return last?.memberId === memberId ? last : null;
};
