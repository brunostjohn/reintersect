import type { TTL } from "@reintersect/database/zero";
import { getAgentConversationOpenQueries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";

interface ConversationOrigin {
  initiatedFromPostId?: string | null;
  copiedFromId?: string | null;
}

interface ConversationPrefetchOptions {
  id: string | undefined;
  origin?: ConversationOrigin;
  enabled?: boolean;
  ttl?: TTL;
}

export const useAgentConversationPrefetch = (getOptions: () => ConversationPrefetchOptions) => {
  const options = $derived(getOptions());
  const id = $derived(options.enabled === false ? undefined : options.id);
  const ttl = $derived(options.ttl);
  const initiatedFromPostId = $derived(options.origin?.initiatedFromPostId);
  const copiedFromId = $derived(options.origin?.copiedFromId);
  const open = $derived(
    id === undefined
      ? undefined
      : getAgentConversationOpenQueries({ conversationId: id, initiatedFromPostId, copiedFromId }),
  );

  usePrefetch(() => ({ queries: open?.conversation, ttl }));
  usePrefetch(() => ({ queries: open?.rootMessages, ttl }));
  usePrefetch(() => ({ queries: open?.firstEventPage, ttl }));
  usePrefetch(() => ({ queries: open?.queuedMessages, ttl }));
  usePrefetch(() => ({ queries: open?.panelTabs, ttl }));
  usePrefetch(() => ({ queries: open?.startedFromPost, ttl }));
  usePrefetch(() => ({ queries: open?.copiedFrom, ttl }));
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
