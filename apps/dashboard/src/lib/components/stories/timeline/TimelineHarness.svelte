<script lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ViewStoryState } from "$lib/components/circleChat/board/viewStoryState";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { type StoryZeroView, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { TIMELINE_STORIES, timelineViewFor } from "./storiesFixtures";

  interface Props {
    children: Snippet;
    theme?: StoryTheme;
    width?: StoryWidth;
    stories?: ReadonlyArray<StoryPageRow>;
    pageState?: ViewStoryState;
    momentsState?: ViewStoryState;
    sourcesState?: ViewStoryState;
    class?: string;
  }

  const {
    children,
    theme = "dark",
    width = "main",
    stories = TIMELINE_STORIES,
    pageState = "populated",
    momentsState = "populated",
    sourcesState = "populated",
    class: className,
  }: Props = $props();

  const views = new Map<string, StoryZeroView>();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setContext(AUTH_CTX_KEY, STORY_ZERO_SESSION);

  setStoryZero((queryName, args) => {
    const key = JSON.stringify([queryName, args, pageState, momentsState, sourcesState]);
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const built = timelineViewFor({
      queryName,
      args,
      stories,
      pageState,
      momentsState,
      sourcesState,
    });

    views.set(key, built);

    return built;
  });
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} {width} class={className}>
    {@render children()}
  </PrimitiveStoryFrame>
</QueryClientProvider>
