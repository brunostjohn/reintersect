<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AppStreamSettingsRowData } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";

  type StoryStreamsState = "loading" | "error" | ReadonlyArray<AppStreamSettingsRowData>;

  interface Props {
    children: Snippet;
    streams?: StoryStreamsState;
  }

  const { children, streams = "loading" }: Props = $props();

  const STORY_CIRCLE = {
    id: "team-story",
    emoji: "🛠️",
    name: "Engineering",
    slug: "engineering",
    teamMembers: [],
    visibility: "public",
  };

  const queryClient = new QueryClient();

  const streamsView = (state: StoryStreamsState) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: state, details: COMPLETE };
  };

  setStoryZero((queryName) => {
    if (queryName === "appStreams.forCircle") return streamsView(streams);

    return { current: STORY_CIRCLE, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-screen bg-background text-foreground">
      {@render children()}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
