<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    ViewCircle,
    ViewConversation,
    ViewerPagesQuery,
    ViewReplyPage,
    ViewReplyRow,
    ViewResources,
  } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import {
    createInfiniteQuery,
    createQuery,
    QueryClient,
    setQueryClientContext,
  } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { provideViewerContent, queryResources } from "./viewerContentStore.svelte";
  import { viewerReplyPaging } from "./viewerQueries";
  import {
    ACTIVE_CIRCLE,
    STORY_BACKEND_URL,
    STORY_HREF,
    storyNavigate,
  } from "./viewerStoryFixtures";
  import { storyReplyPage, storyResponse } from "./viewerStoryPaging";

  interface Props {
    rows: ReadonlyArray<ViewReplyRow>;
    conversation?: ViewConversation;
    rowResources?: ViewResources;
    circle?: ViewCircle;
    around?: string | null;
    mode?: StoryMode;
    children: Snippet<[ViewerPagesQuery<ViewReplyPage>]>;
  }

  const {
    rows,
    conversation,
    rowResources,
    circle = ACTIVE_CIRCLE,
    around = null,
    mode = "seeded",
    children,
  }: Props = $props();

  const QUERY_KEY = ["connect-view-story", "replies"];
  const HEADER_KEY = ["connect-view-story", "conversation"];

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  // svelte-ignore state_referenced_locally
  const paging = viewerReplyPaging(around);

  setQueryClientContext(client);
  // svelte-ignore state_referenced_locally
  if (conversation !== undefined) client.setQueryData(HEADER_KEY, conversation);
  // svelte-ignore state_referenced_locally
  if (mode === "seeded") {
    client.setQueryData(QUERY_KEY, {
      pages: [storyReplyPage({ rows, param: paging.initialPageParam, resources: rowResources })],
      pageParams: [paging.initialPageParam],
    });
  }

  const header = createQuery(
    () => ({
      queryKey: HEADER_KEY,
      queryFn: () => new Promise<ViewConversation>(() => undefined),
    }),
    () => client,
  );
  const query = createInfiniteQuery(
    () => ({
      queryKey: QUERY_KEY,
      ...paging,
      queryFn: ({ pageParam }) =>
        storyResponse({
          mode,
          build: () => storyReplyPage({ rows, param: pageParam, resources: rowResources }),
        }),
    }),
    () => client,
  );

  const sources = [
    queryResources(header, ({ resources }) => [resources]),
    queryResources(query, ({ pages }) => Array.map(pages, ({ resources }) => resources)),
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
