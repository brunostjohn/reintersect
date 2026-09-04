<script lang="ts">
  import { getInitialAgentConversationEventPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  interface Props {
    id: string;
    originPostId?: string;
  }

  const { id, originPostId }: Props = $props();

  const _conversationPrefetch = usePrefetch(() => ({
    queries: queries.ai.conversation({ id }),
  }));

  const _eventsPrefetch = usePrefetch(() => ({
    queries: getInitialAgentConversationEventPageQuery({ conversationId: id }),
  }));

  const _queuedMessagesPrefetch = usePrefetch(() => ({
    queries: queries.ai.queuedMessages({ conversationId: id }),
  }));

  const _originPostPrefetch = usePrefetch(() => ({
    queries:
      originPostId === undefined ? undefined : queries.posts.recent({ postIds: [originPostId] }),
  }));
</script>
