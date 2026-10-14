<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    ViewChatPage,
    ViewChatRow,
    ViewCircle,
    ViewerListEntry,
    ViewerPagesQuery,
    ViewResources,
  } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import { createInfiniteQuery, QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { provideViewerContent, queryResources } from "./viewerContentStore.svelte";
  import { viewerChatPaging } from "./viewerQueries";
  import {
    ACTIVE_CIRCLE,
    STORY_BACKEND_URL,
    STORY_HREF,
    storyNavigate,
  } from "./viewerStoryFixtures";
  import { storyChatPage, storyResponse } from "./viewerStoryPaging";

  interface Props {
    rows: ReadonlyArray<ViewChatRow>;
    resources?: ViewResources;
    circle?: ViewCircle;
    around?: string | null;
    entry?: ViewerListEntry;
    mode?: StoryMode;
    children: Snippet<[ViewerPagesQuery<ViewChatPage>]>;
  }

  const {
    rows,
    resources,
    circle = ACTIVE_CIRCLE,
    around = null,
    entry = "end",
    mode = "seeded",
    children,
  }: Props = $props();

  const QUERY_KEY = ["connect-view-story", "chat"];

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  // svelte-ignore state_referenced_locally
  const paging = viewerChatPaging(around);

  setQueryClientContext(client);
  // svelte-ignore state_referenced_locally
  if (mode === "seeded") {
    client.setQueryData(QUERY_KEY, {
      pages: [storyChatPage({ rows, param: paging.initialPageParam, entry, resources })],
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
          build: () => storyChatPage({ rows, param: pageParam, entry, resources }),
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
