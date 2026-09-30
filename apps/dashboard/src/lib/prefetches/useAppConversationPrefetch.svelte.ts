import type { TTL } from "@reintersect/database/zero";
import { getInitialAppConversationPageQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { appStreamScope } from "$lib/components/teams/apps/appStreamScope";
import { useZeroQuery } from "$lib/components/zero";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";

interface AppConversationPrefetchTarget {
  teamId: string;
  streamId?: string | null;
  showAll?: boolean;
}

interface AppConversationPrefetchOptions {
  target: AppConversationPrefetchTarget | undefined;
  ttl?: TTL;
}

export const useAppConversationPrefetch = (options: () => AppConversationPrefetchOptions) => {
  const target = $derived(options().target);
  const streams = useZeroQuery(
    () => (target ? queries.appStreams.forCircle({ teamId: target.teamId }) : undefined),
    () => ({ ttl: options().ttl ?? INTENT_PREFETCH_TTL }),
  );

  const conversations = usePrefetch(() => ({
    queries:
      target && streams.complete && !streams.stale
        ? getInitialAppConversationPageQuery({
            teamId: target.teamId,
            ...appStreamScope({
              streams: streams.current ?? [],
              requestedStreamId: target.streamId,
              showAll: target.showAll ?? false,
            }),
          })
        : undefined,
    ttl: options().ttl ?? INTENT_PREFETCH_TTL,
  }));

  return {
    get ready() {
      if (!target || streams.error) return true;
      if (!streams.complete || streams.stale) return false;
      return (
        streams.notFound || conversations.complete === true || conversations.error !== undefined
      );
    },
  };
};

export const useAppConversationPrefetchIntent = (
  target: () => AppConversationPrefetchTarget | undefined,
) => {
  const intent = usePrefetchIntent();

  useAppConversationPrefetch(() => ({ target: intent.active ? target() : undefined }));

  return intent;
};
