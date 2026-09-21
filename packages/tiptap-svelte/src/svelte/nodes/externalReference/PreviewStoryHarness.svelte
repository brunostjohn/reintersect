<script lang="ts">
  import type { LinearReferenceStoryMode } from "./storyFixtures";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import Preview from "./Preview.svelte";
  import { createLinearStoryAdapter, LINEAR_STORY_ISSUE } from "./storyFixtures";

  interface Props {
    mode: LinearReferenceStoryMode;
  }

  const { mode }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const adapter = $derived(createLinearStoryAdapter(mode));

  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <Preview target={LINEAR_STORY_ISSUE} {adapter} />
  </div>
</QueryClientProvider>
