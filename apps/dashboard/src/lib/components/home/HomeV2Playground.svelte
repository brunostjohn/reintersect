<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { HomeStoryState } from "./homeV2StoryFixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import HomeV2 from "./HomeV2.svelte";
  import { homeStoryView } from "./homeV2StoryFixtures";

  interface Props {
    state: HomeStoryState;
    theme?: StoryTheme;
  }

  const { state, theme }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: "static", refetchOnWindowFocus: false } },
  });

  setStoryZero(homeStoryView(untrack(() => state)), () => Promise.resolve());
  setIsPhoneContext();
  provideCircleFeedPageSize();
  provideCircleActivityVisit();
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} width="main" class="mx-auto p-4 sm:p-6">
    <HomeV2 />
  </PrimitiveStoryFrame>
</QueryClientProvider>
