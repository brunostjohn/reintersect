import type { TTL } from "@reintersect/database/zero";
import { getInitialAgentConversationEventPageQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";

interface ConversationPrefetchOptions {
  id: string | undefined;
  originPostId?: string;
  enabled?: boolean;
  ttl?: TTL;
}

export const useAgentConversationPrefetch = (getOptions: () => ConversationPrefetchOptions) => {
  const options = $derived(getOptions());
  const id = $derived(options.enabled === false ? undefined : options.id);
  const ttl = $derived(options.ttl);
  const originPostId = $derived(id === undefined ? undefined : options.originPostId);

  usePrefetch(() => ({
    queries: id === undefined ? undefined : queries.ai.conversation({ id }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      id === undefined
        ? undefined
        : getInitialAgentConversationEventPageQuery({ conversationId: id }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: id === undefined ? undefined : queries.ai.queuedMessages({ conversationId: id }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      originPostId === undefined ? undefined : queries.posts.recent({ postIds: [originPostId] }),
    ttl,
  }));
};

export const useAgentConversationPrefetchIntent = (
  getOptions: () => ConversationPrefetchOptions,
) => {
  const intent = usePrefetchIntent();
  useAgentConversationPrefetch(() => {
    const options = getOptions();
    return {
      ...options,
      enabled: intent.active && options.enabled !== false,
      ttl: options.ttl ?? INTENT_PREFETCH_TTL,
    };
  });

  return { intent: intent.attach };
};
