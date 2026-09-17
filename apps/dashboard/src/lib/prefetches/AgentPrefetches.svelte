<script lang="ts">
  import { getInitialAgentSidebarConversationsPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { availableModelsQueryOptions } from "$lib/components/agents/composer";
  import { useAuthContext } from "$lib/components/authGuard/context";

  const auth = useAuthContext();
  const queryClient = useQueryClient();

  const _conversationsPrefetch = usePrefetch(() => ({
    queries: getInitialAgentSidebarConversationsPageQuery(),
  }));

  const _modelProvidersPrefetch = usePrefetch(() => ({
    queries: queries.ai.modelProviders({}),
  }));

  $effect(() => {
    void queryClient.prefetchQuery(availableModelsQueryOptions(auth.userId));
  });
</script>
