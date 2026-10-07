<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewCircle, ViewerResourceSource, ViewResources } from "./types";
  import ReintersectWordmark from "@reintersect/ui/components/ReintersectWordmark";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { provideServerFaces } from "@reintersect/ui/serverFaces";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { provideViewerContent } from "./viewerContentStore.svelte";
  import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
  import {
    ACTIVE_CIRCLE,
    STORY_BACKEND_URL,
    STORY_HREF,
    storyNavigate,
  } from "./viewerStoryFixtures";

  interface Props {
    resources?: ViewResources;
    circle?: ViewCircle;
    headerEnd?: Snippet;
    children: Snippet;
  }

  const {
    resources = EMPTY_VIEWER_RESOURCES,
    circle = ACTIVE_CIRCLE,
    headerEnd,
    children,
  }: Props = $props();

  const loaded: ViewerResourceSource = {
    get pages() {
      return [resources];
    },
    status: "success",
    fetchStatus: "idle",
    error: undefined,
    refetch: () => undefined,
  };

  setIsPhoneContext();
  provideServerFaces();
  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  provideViewerContent({
    backendUrl: () => STORY_BACKEND_URL,
    circle: () => circle,
    homeHref: () => STORY_HREF,
    sources: () => [loaded],
    navigate: storyNavigate,
  });
</script>

<Tooltip.Provider>
  <div
    class="h-svh overflow-y-auto bg-background text-foreground [scrollbar-gutter:stable]"
    style:overflow-y="auto"
    data-testid="connect-viewer-story-scroller"
  >
    <div class="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 pb-12 pt-5 sm:px-6 sm:pt-8">
      <header class="flex h-8 items-center gap-4">
        <ReintersectWordmark class="h-[18px] w-auto shrink-0" />
        {#if headerEnd}
          <div class="min-w-0 flex-1">{@render headerEnd()}</div>
        {/if}
      </header>
      <main class="flex flex-1 flex-col pt-6 sm:pt-8">
        {@render children()}
      </main>
    </div>
  </div>
</Tooltip.Provider>
