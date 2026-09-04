<script lang="ts">
  import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    postId: string;
    teamId?: string;
  }

  const { postId, teamId }: Props = $props();

  const _thisPostPrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries: queries.posts.thisPost({ postId }),
  }));

  const _watermarkPrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries: queries.posts.isSubscribed({ postId }),
  }));

  const postQuery = useZeroQuery(
    () => (teamId === undefined ? queries.posts.thisPost({ postId }) : undefined),
    { ttl: INTENT_PREFETCH_TTL },
  );
  const eventsTeamId = $derived(teamId ?? postQuery.current?.teamId);

  const _eventsPrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries:
      eventsTeamId === undefined
        ? undefined
        : getInitialConversationEventPageQuery({ postId, teamId: eventsTeamId }),
  }));

  const _agentRunsPrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries:
      eventsTeamId === undefined
        ? undefined
        : queries.ai.conversationsForPost({ postId, teamId: eventsTeamId }),
  }));
</script>
