<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { QueryClient } from "@tanstack/svelte-query";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import DisconnectDialog from "$lib/components/ui/settings/parts/agents/DisconnectDialog.svelte";

  interface Props {
    id: string;
    provider: ModelProvider;
    queryClient: QueryClient;
  }

  const { id, provider, queryClient }: Props = $props();

  let open = $state(true);
</script>

<QueryClientProvider client={queryClient}>
  <DisconnectDialog bind:open {id} {provider} />
</QueryClientProvider>
