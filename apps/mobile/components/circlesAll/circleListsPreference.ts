import { Array, Option, Schema } from "effect";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import { useActiveMemberIds } from "@/lib/member";

const STORAGE_PREFIX = "reintersect::preferences::circle-lists";

const CircleListsSchema = Schema.Struct({
  activeHidden: Schema.optional(Schema.Boolean),
  expandedSections: Schema.optional(Schema.Array(Schema.String)),
});

type CircleListsState = typeof CircleListsSchema.Type;

const EMPTY: CircleListsState = {};

const decodeStored = Schema.decodeUnknownOption(Schema.parseJson(CircleListsSchema));

const readStored = Option.liftThrowable((key: string) => Storage.getItemSync(key));

const writeStored = Option.liftThrowable((key: string, state: CircleListsState) =>
  Storage.setItemSync(key, JSON.stringify(state)),
);

const listeners = new Set<() => void>();
const cache = new Map<string, CircleListsState>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const read = (key: string) => {
  const cached = cache.get(key);
  if (cached) return cached;

  const stored = readStored(key).pipe(
    Option.flatMap(Option.fromNullable),
    Option.flatMap(decodeStored),
    Option.getOrElse(() => EMPTY),
  );
  cache.set(key, stored);
  return stored;
};

const write = (key: string, next: CircleListsState) => {
  const merged = { ...read(key), ...next };

  cache.set(key, merged);
  writeStored(key, merged);
  for (const listener of listeners) listener();
};

export const useCircleListExpanded = (section: string) => {
  const { userId } = useActiveMemberIds();
  const key = `${STORAGE_PREFIX}::${userId}`;
  const state = useSyncExternalStore(subscribe, () => read(key));
  const expanded = Array.contains(state.expandedSections ?? [], section);

  const setExpanded = (next: boolean) => {
    const others = Array.filter(read(key).expandedSections ?? [], (entry) => entry !== section);

    write(key, { expandedSections: next ? Array.append(others, section) : others });
  };

  return { expanded, setExpanded };
};
