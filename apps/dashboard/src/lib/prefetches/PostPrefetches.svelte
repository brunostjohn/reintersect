<script lang="ts">
  import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    postId: string;
    teamId?: string;
  }

  const { postId, teamId }: Props = $props();

  const _thisPostPrefetch = usePrefetch(() => ({
    queries: queries.posts.thisPost({ postId }),
  }));

  const _watermarkPrefetch = usePrefetch(() => ({
    queries: queries.posts.isSubscribed({ postId }),
  }));

  const postQuery = useZeroQuery(() =>
    teamId === undefined ? queries.posts.thisPost({ postId }) : undefined,
  );
  const eventsTeamId = $derived(teamId ?? postQuery.current?.teamId);

  const _eventsPrefetch = usePrefetch(() => ({
    queries:
      eventsTeamId === undefined
        ? undefined
        : getInitialConversationEventPageQuery({ postId, teamId: eventsTeamId }),
  }));

  const _agentRunsPrefetch = usePrefetch(() => ({
    queries:
      eventsTeamId === undefined
        ? undefined
        : queries.ai.conversationsForPost({ postId, teamId: eventsTeamId }),
  }));
</script>
