import { Option, Schema } from "effect";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

const STORAGE_PREFIX = "reintersect::preferences::dismissed-reply-hints";
const DISMISSED_LIMIT = 200;

const decodeDismissed = Schema.decodeUnknownOption(Schema.parseJson(Schema.Array(Schema.String)));

const listeners = new Set<() => void>();
const cache = new Map<string, readonly string[]>();

const storageKey = (userId: string) => `${STORAGE_PREFIX}::${userId}`;

const readStored = Option.liftThrowable((userId: string) =>
  Storage.getItemSync(storageKey(userId)),
);

const writeStored = Option.liftThrowable((userId: string, replyIds: readonly string[]) =>
  Storage.setItemSync(storageKey(userId), JSON.stringify(replyIds)),
);

const dismissedFor = (userId: string) => {
  const cached = cache.get(userId);
  if (cached) return cached;

  const stored = readStored(userId).pipe(
    Option.flatMap(decodeDismissed),
    Option.getOrElse((): readonly string[] => []),
  );
  cache.set(userId, stored);
  return stored;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const dismissReplyHint = (userId: string, replyId: string) => {
  const next = [replyId, ...dismissedFor(userId).filter((id) => id !== replyId)].slice(
    0,
    DISMISSED_LIMIT,
  );

  cache.set(userId, next);
  writeStored(userId, next);
  for (const listener of listeners) listener();
};

export const useReplyHintDismissed = (userId: string, replyId: string) =>
  useSyncExternalStore(subscribe, () => dismissedFor(userId).includes(replyId));

export const useDismissedReplyHints = (userId: string) =>
  useSyncExternalStore(subscribe, () => dismissedFor(userId));
