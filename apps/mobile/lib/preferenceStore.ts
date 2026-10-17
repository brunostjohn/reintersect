import { Option, Schema } from "effect";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

const readStored = Option.liftThrowable((key: string) => Storage.getItemSync(key));

const writeStored = Option.liftThrowable((key: string, value: string) =>
  Storage.setItemSync(key, value),
);

export interface PreferenceStoreOptions<A, I extends string> {
  readonly schema: Schema.Schema<A, I>;
  readonly fallback: NoInfer<A>;
}

export const createPreferenceStore = <A, I extends string>({
  schema,
  fallback,
}: PreferenceStoreOptions<A, I>) => {
  const decode = Schema.decodeUnknownOption(schema);
  const encode = Schema.encodeOption(schema);
  const cache = new Map<string, { readonly value: A }>();
  const listeners = new Set<() => void>();

  const read = (key: string) => {
    const cached = cache.get(key);
    if (cached) return cached.value;

    const value = readStored(key).pipe(
      Option.flatMap(Option.fromNullable),
      Option.flatMap(decode),
      Option.getOrElse(() => fallback),
    );
    cache.set(key, { value });

    return value;
  };

  const write = (key: string, value: A) => {
    cache.set(key, { value });
    for (const listener of listeners) listener();

    return Option.isSome(Option.flatMap(encode(value), (encoded) => writeStored(key, encoded)));
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  };

  return { read, write, subscribe };
};

export interface PreferenceStore<A> {
  readonly read: (key: string) => A;
  readonly subscribe: (listener: () => void) => () => void;
}

export const usePreference = <A>(store: PreferenceStore<A>, key: string) =>
  useSyncExternalStore(store.subscribe, () => store.read(key));
