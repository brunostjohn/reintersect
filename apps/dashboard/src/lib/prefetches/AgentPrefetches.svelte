<script lang="ts">
  import { getInitialAgentSidebarConversationsPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { availableModelsQueryOptions } from "$lib/components/agents/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { SIDEBAR_CONVERSATION_LIMIT } from "$lib/components/ui/sidebar/agents/constants";
  import { useZeroQuery } from "$lib/components/zero";
  import AgentConversationPrefetches from "$lib/prefetches/AgentConversationPrefetches.svelte";

  const auth = useAuthContext();
  const queryClient = useQueryClient();

  const _conversationsPrefetch = usePrefetch(() => ({
    queries: getInitialAgentSidebarConversationsPageQuery(),
  }));

  const _modelProvidersPrefetch = usePrefetch(() => ({
    queries: queries.ai.modelProviders({}),
  }));

  const conversationsQuery = useZeroQuery(() => getInitialAgentSidebarConversationsPageQuery());

  const sidebarConversations = $derived(
    (conversationsQuery.current ?? [])
      .flatMap(({ conversation }) => (conversation === undefined ? [] : [{ id: conversation.id }]))
      .slice(0, SIDEBAR_CONVERSATION_LIMIT),
  );

  $effect(() => {
    void queryClient.prefetchQuery(availableModelsQueryOptions(auth.userId));
  });
</script>

{#each sidebarConversations as { id } (id)}
  <AgentConversationPrefetches {id} />
{/each}
