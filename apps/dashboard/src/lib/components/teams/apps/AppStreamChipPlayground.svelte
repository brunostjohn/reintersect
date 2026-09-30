<script lang="ts">
  import type { AppStream } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { UNKNOWN } from "$lib/components/agents/storyZero";
  import AppStreamChip from "./AppStreamChip.svelte";
  import { setAppStreamsStoryZero } from "./appStreamsStoryFixtures";

  interface Props {
    stream: AppStream;
    selected?: boolean;
    count?: number;
  }

  const { stream, selected = false, count = 0 }: Props = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();

  let chosen = $derived(selected);

  setAppStreamsStoryZero(() => ({ current: undefined, details: UNKNOWN }));
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background p-6 text-foreground">
    <AppStreamChip
      {stream}
      selected={chosen}
      {count}
      teamSlug="product"
      teamId="team-story"
      onSelect={() => (chosen = !chosen)}
    />
  </main>
</QueryClientProvider>
