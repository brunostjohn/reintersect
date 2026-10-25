<script lang="ts">
  import { getInitialAgentSidebarConversationsPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch, useZeroQuery } from "@reintersect/zero-svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { refreshAvailableModels } from "$lib/components/agents/composer";
  import { useAuthContext } from "$lib/components/authGuard/context";

  const auth = useAuthContext();
  const queryClient = useQueryClient();

  const _conversationsPrefetch = usePrefetch(() => ({
    queries: getInitialAgentSidebarConversationsPageQuery(),
  }));
  const _pinnedConversationsPrefetch = usePrefetch(() => ({
    queries: queries.ai.pinnedConversations({}),
  }));

  const providers = useZeroQuery(() => queries.ai.modelProviders({}));
  const providerRevision = $derived(
    !providers.complete
      ? undefined
      : JSON.stringify(
          (providers.current ?? [])
            .map(({ id, refreshFailedAt }) => [id, refreshFailedAt])
            .toSorted(),
        ),
  );

  $effect(() => {
    if (providerRevision === undefined) return;

    void refreshAvailableModels(queryClient, auth.userId).catch(() => undefined);
  });
</script>
