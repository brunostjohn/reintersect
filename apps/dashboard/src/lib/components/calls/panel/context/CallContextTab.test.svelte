<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import CallContextTab from "./CallContextTab.svelte";

  const props: ComponentProps<typeof CallContextTab> = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();
  setStoryZero(() => ({ current: undefined, details: COMPLETE }));
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <CallContextTab {...props} />
  </Tooltip.Provider>
</QueryClientProvider>
