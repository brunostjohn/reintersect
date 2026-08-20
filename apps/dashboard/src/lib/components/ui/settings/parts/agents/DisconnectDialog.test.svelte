<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { QueryClient } from "@tanstack/svelte-query";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import DisconnectDialog from "$lib/components/ui/settings/parts/agents/DisconnectDialog.svelte";

  interface Props {
    provider: ModelProvider;
    queryClient: QueryClient;
  }

  const { provider, queryClient }: Props = $props();

  let open = $state(true);
</script>

<QueryClientProvider client={queryClient}>
  <DisconnectDialog bind:open {provider} />
</QueryClientProvider>
