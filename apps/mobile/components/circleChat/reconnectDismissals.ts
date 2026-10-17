import { Option, Schema } from "effect";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "reintersect::preferences::connect-reconnect-dismissed";

const decodeDismissed = Schema.decodeUnknownOption(Schema.parseJson(Schema.Array(Schema.String)));

const listeners = new Set<() => void>();
const cache: { current: ReadonlyArray<string> | null } = { current: null };

const readStored = Option.liftThrowable(() => Storage.getItemSync(STORAGE_KEY));

const writeStored = Option.liftThrowable((teamIds: ReadonlyArray<string>) =>
  Storage.setItemSync(STORAGE_KEY, JSON.stringify(teamIds)),
);

const dismissedCircles = () => {
  if (cache.current !== null) return cache.current;

  const stored = readStored().pipe(
    Option.flatMap(decodeDismissed),
    Option.getOrElse((): ReadonlyArray<string> => []),
  );
  cache.current = stored;

  return stored;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const dismissReconnect = (teamId: string) => {
  const next = [...dismissedCircles().filter((id) => id !== teamId), teamId];

  cache.current = next;
  writeStored(next);
  for (const listener of listeners) listener();
};

export const useReconnectDismissed = (teamId: string) =>
  useSyncExternalStore(subscribe, () => dismissedCircles().includes(teamId));
