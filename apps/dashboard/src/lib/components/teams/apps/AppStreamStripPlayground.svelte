<script lang="ts">
  import type { AppStream } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { useZeroQuery } from "$lib/components/zero";
  import AppStreamStrip from "./AppStreamStrip.svelte";
  import { setAppStreamsStoryZero } from "./appStreamsStoryFixtures";

  type StoryStreamsState = "loading" | "error" | ReadonlyArray<AppStream>;

  interface Props {
    streams: StoryStreamsState;
    counts?: Readonly<Record<string, number>>;
    initialSelectedId?: string | null;
  }

  const { streams, counts = {}, initialSelectedId = null }: Props = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();

  const streamsView = (state: StoryStreamsState) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: state, details: COMPLETE };
  };

  setAppStreamsStoryZero((queryName) =>
    queryName === "appStreams.forCircle"
      ? streamsView(streams)
      : { current: undefined, details: UNKNOWN },
  );

  const streamsQuery = useZeroQuery(() => queries.appStreams.forCircle({ teamId: "team-story" }));

  let selectedId = $derived(initialSelectedId);
  let showAll = $state(false);
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">
    <div class="mx-auto w-full max-w-[704px] px-4 py-6">
      {#if streamsQuery.error}
        <p class="py-10 text-center text-sm text-muted-foreground">Couldn't load app streams.</p>
      {:else if (streamsQuery.current ?? []).length > 0}
        <AppStreamStrip
          streams={streamsQuery.current ?? []}
          {selectedId}
          {showAll}
          teamSlug="product"
          teamId="team-story"
          countFor={(id) => counts[id] ?? 0}
          onSelect={(id) => (selectedId = id)}
          onToggleShowAll={() => (showAll = !showAll)}
        />
      {/if}
    </div>
  </main>
</QueryClientProvider>
