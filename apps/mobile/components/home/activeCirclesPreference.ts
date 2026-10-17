import { Option, Schema } from "effect";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import { useActiveMemberIds } from "@/lib/member";

const STORAGE_PREFIX = "reintersect::preferences::home-active-circles-hidden";

const decodeStored = Schema.decodeUnknownOption(Schema.parseJson(Schema.Boolean));

const readStored = Option.liftThrowable((key: string) => Storage.getItemSync(key));

const writeStored = Option.liftThrowable((key: string, hidden: boolean) =>
  Storage.setItemSync(key, JSON.stringify(hidden)),
);

const listeners = new Set<() => void>();
const cache = new Map<string, boolean>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const read = (key: string) => {
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  const stored = readStored(key).pipe(
    Option.flatMap(Option.fromNullable),
    Option.flatMap(decodeStored),
    Option.getOrElse(() => false),
  );
  cache.set(key, stored);
  return stored;
};

const write = (key: string, hidden: boolean) => {
  cache.set(key, hidden);
  writeStored(key, hidden);
  for (const listener of listeners) listener();
};

export const useActiveCirclesHidden = () => {
  const { userId } = useActiveMemberIds();
  const key = `${STORAGE_PREFIX}::${userId}`;
  const hidden = useSyncExternalStore(subscribe, () => read(key));

  return { hidden, setHidden: (next: boolean) => write(key, next) };
};
