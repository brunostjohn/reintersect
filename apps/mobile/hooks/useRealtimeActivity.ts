import type { TypingScope } from "@reintersect/effect/schema";
import { useEffect, useSyncExternalStore } from "react";
import { useRealtimeActivityStore } from "@/lib/realtimeActivity/context";

const EMPTY_MEMBER_IDS: ReadonlyArray<string> = [];

const subscribeNoop = () => () => {};

type MaybeScope = TypingScope | null | undefined;

export const useTypingWatch = (scope: MaybeScope): ReadonlyArray<string> => {
  const store = useRealtimeActivityStore();
  const scopeKey = store && scope ? store.scopeKey(scope) : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: scopeKey is the scope's stable identity; the inline scope object changes reference every render
  useEffect(() => {
    if (!(store && scope)) return;

    const unregister = store.registerTypingScope(scope);
    return () => {
      unregister();
    };
  }, [store, scopeKey]);

  return useSyncExternalStore(store ? store.subscribe : subscribeNoop, () =>
    store && scope ? store.getTypers(scope) : EMPTY_MEMBER_IDS,
  );
};

export interface TypingBroadcast {
  readonly pulse: () => void;
  readonly stop: () => void;
}

export const useTypingBroadcast = (scope: MaybeScope): TypingBroadcast => {
  const store = useRealtimeActivityStore();
  const scopeKey = store && scope ? store.scopeKey(scope) : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: scopeKey is the scope's stable identity; the inline scope object changes reference every render
  useEffect(() => {
    if (!(store && scope)) return;

    return () => {
      store.stopTyping(scope);
    };
  }, [store, scopeKey]);

  return {
    pulse: () => {
      if (store && scope) store.pulseTyping(scope);
    },
    stop: () => {
      if (store && scope) store.stopTyping(scope);
    },
  };
};

interface UsePostPresenceOptions {
  readonly viewing?: boolean;
}

export const usePostPresence = (
  postId: string | null | undefined,
  options: UsePostPresenceOptions = {},
) => {
  const store = useRealtimeActivityStore();
  const viewing = options.viewing === true;

  useEffect(() => {
    if (!(store && postId)) return;

    const unregisterObserved = store.registerObservedPost(postId);
    const unregisterViewing = viewing ? store.registerViewingPost(postId) : undefined;
    return () => {
      unregisterObserved();
      unregisterViewing?.();
    };
  }, [store, postId, viewing]);

  const memberIds = useSyncExternalStore(store ? store.subscribe : subscribeNoop, () =>
    store && postId ? store.getPostViewerMemberIds(postId) : EMPTY_MEMBER_IDS,
  );

  return { memberIds, viewerCount: memberIds.length };
};

export const useViewingDm = (memberId: string | null | undefined) => {
  const store = useRealtimeActivityStore();

  useEffect(() => {
    if (!(store && memberId)) return;

    return store.registerViewingDm(memberId);
  }, [store, memberId]);
};
