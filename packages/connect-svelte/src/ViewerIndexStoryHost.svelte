<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    ViewCircle,
    ViewConversationPage,
    ViewConversationSummary,
    ViewerPagesQuery,
    ViewResources,
  } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import { createInfiniteQuery, QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { provideViewerContent, queryResources } from "./viewerContentStore.svelte";
  import { viewerIndexPaging } from "./viewerQueries";
  import {
    ACTIVE_CIRCLE,
    STORY_BACKEND_URL,
    STORY_HREF,
    storyNavigate,
  } from "./viewerStoryFixtures";
  import { storyConversationPage, storyResponse } from "./viewerStoryPaging";

  interface Props {
    conversations: ReadonlyArray<ViewConversationSummary>;
    resources?: ViewResources;
    circle?: ViewCircle;
    around?: string | null;
    mode?: StoryMode;
    children: Snippet<[ViewerPagesQuery<ViewConversationPage>]>;
  }

  const {
    conversations,
    resources,
    circle = ACTIVE_CIRCLE,
    around = null,
    mode = "seeded",
    children,
  }: Props = $props();

  const QUERY_KEY = ["connect-view-story", "conversations"];

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  // svelte-ignore state_referenced_locally
  const paging = viewerIndexPaging(around);

  setQueryClientContext(client);
  // svelte-ignore state_referenced_locally
  if (mode === "seeded") {
    client.setQueryData(QUERY_KEY, {
      pages: [storyConversationPage({ conversations, param: paging.initialPageParam, resources })],
      pageParams: [paging.initialPageParam],
    });
  }

  const query = createInfiniteQuery(
    () => ({
      queryKey: QUERY_KEY,
      ...paging,
      queryFn: ({ pageParam }) =>
        storyResponse({
          mode,
          build: () => storyConversationPage({ conversations, param: pageParam, resources }),
        }),
    }),
    () => client,
  );
  const sources = [
    queryResources(query, ({ pages }) => Array.map(pages, (page) => page.resources)),
  ];

  provideViewerContent({
    backendUrl: () => STORY_BACKEND_URL,
    circle: () => circle,
    homeHref: () => STORY_HREF,
    sources: () => sources,
    navigate: storyNavigate,
  });
</script>

{@render children(query)}
