<script lang="ts">
  import type { Snippet } from "svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { STORY_MODELS } from "$lib/components/agents/composer/ComposerStoryProvider.svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const modelsKey = availableModelsQueryKey(auth.userId);

  queryClient.setQueryDefaults(modelsKey, { staleTime: Number.POSITIVE_INFINITY, retry: false });
  queryClient.setQueryData(modelsKey, { models: STORY_MODELS });
</script>

{@render children()}
