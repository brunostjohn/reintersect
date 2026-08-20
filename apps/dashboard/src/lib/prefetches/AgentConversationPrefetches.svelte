<script lang="ts">
  import { getInitialAgentConversationEventPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const _conversationPrefetch = usePrefetch(() => ({
    queries: queries.ai.conversation({ id }),
  }));

  const _eventsPrefetch = usePrefetch(() => ({
    queries: getInitialAgentConversationEventPageQuery({ conversationId: id }),
  }));
</script>
