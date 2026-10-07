<script lang="ts">
  import type { ViewCircle, ViewConversationPage } from "./types";
  import {
    createInfiniteQuery,
    createQuery,
    QueryClient,
    setQueryClientContext,
  } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import ViewerIndex from "./ViewerIndex.svelte";
  import ViewerShell from "./ViewerShell.svelte";
  import { queryResources } from "./viewerContentStore.svelte";
  import { viewerCircleQuery, viewerConversationsQuery } from "./viewerQueries";
  import { STORY_HREF, STORY_START, storyNavigate } from "./viewerStoryFixtures";

  interface Props {
    circle: ViewCircle;
    pages: ReadonlyArray<ViewConversationPage>;
    fetch: typeof globalThis.fetch;
    browser: boolean;
  }

  const { circle, pages, fetch, browser }: Props = $props();

  const BACKEND_URL = "https://api.test";

  const LINK = {
    apiUrl: "https://share.test/connect/conn_story/key_story/api",
    connectionId: "conn_story",
    key: "key_story",
  };

  // svelte-ignore state_referenced_locally
  const client = new QueryClient({ defaultOptions: { queries: { enabled: browser } } });
  // svelte-ignore state_referenced_locally
  const circleOptions = viewerCircleQuery({ ...LINK, fetch });
  // svelte-ignore state_referenced_locally
  const conversationOptions = viewerConversationsQuery({ ...LINK, fetch, around: null });

  // svelte-ignore state_referenced_locally
  client.setQueryData(circleOptions.queryKey, circle);
  // svelte-ignore state_referenced_locally
  client.setQueryData(conversationOptions.queryKey, {
    pages: [...pages],
    pageParams: Array.map(pages, () => conversationOptions.initialPageParam),
  });
  setQueryClientContext(client);

  const circleQuery = createQuery(
    () => circleOptions,
    () => client,
  );
  const conversations = createInfiniteQuery(
    () => conversationOptions,
    () => client,
  );
  const sources = [
    queryResources(conversations, ({ pages: loaded }) =>
      Array.map(loaded, ({ resources }) => resources),
    ),
  ];
</script>

<div class="h-[600px] overflow-y-auto" style="overflow-y: auto" data-testid="viewer-scroller">
  <ViewerShell
    backendUrl={BACKEND_URL}
    circle={circleQuery.data}
    resources={sources}
    variant="circle"
    homeHref={STORY_HREF}
    start={STORY_START}
    navigate={storyNavigate}
  >
    <ViewerIndex
      {conversations}
      restore={null}
      conversationHref={(postId) => `/connect/conn_story/key_story/c/${postId}`}
      onAnchor={() => undefined}
    />
  </ViewerShell>
</div>
