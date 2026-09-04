<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import UserMessage from "$lib/components/agents/messages/UserMessage.svelte";

  type Props = ComponentProps<typeof UserMessage>;

  const props: Props = $props();

  const queryClient = new QueryClient();
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <UserMessage {...props} />
  </Tooltip.Provider>
</QueryClientProvider>
