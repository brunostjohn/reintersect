<script lang="ts">
  import type { ViewCircle, ViewConversation, ViewerHashTarget, ViewReplyPage } from "./types";
  import {
    createInfiniteQuery,
    createQuery,
    QueryClient,
    setQueryClientContext,
  } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import ViewerConversation from "./ViewerConversation.svelte";
  import ViewerShell from "./ViewerShell.svelte";
  import { queryResources } from "./viewerContentStore.svelte";
  import { viewerCircleQuery, viewerConversationQuery, viewerRepliesQuery } from "./viewerQueries";
  import { STORY_HREF, STORY_START, storyNavigate } from "./viewerStoryFixtures";

  interface Props {
    circle: ViewCircle;
    conversation: ViewConversation;
    pages: ReadonlyArray<ViewReplyPage>;
    target: ViewerHashTarget | null;
    fetch: typeof globalThis.fetch;
    browser: boolean;
    includeReplies?: boolean;
    composer?: boolean;
  }

  const {
    circle,
    conversation,
    pages,
    target,
    fetch,
    browser,
    includeReplies = true,
    composer,
  }: Props = $props();

  const BACKEND_URL = "https://api.test";

  const LINK = {
    apiUrl: "https://share.test/connect/conn_story/key_story/api",
    connectionId: "conn_story",
    key: "key_story",
  };

  // svelte-ignore state_referenced_locally
  const around = target?.kind === "reply" ? target.replyId : null;
  // svelte-ignore state_referenced_locally
  const client = new QueryClient({ defaultOptions: { queries: { enabled: browser } } });
  // svelte-ignore state_referenced_locally
  const circleOptions = viewerCircleQuery({ ...LINK, fetch });
  // svelte-ignore state_referenced_locally
  const headerOptions = viewerConversationQuery({ ...LINK, fetch, postId: conversation.id });
  // svelte-ignore state_referenced_locally
  const replyOptions = viewerRepliesQuery({ ...LINK, fetch, postId: conversation.id, around });

  // svelte-ignore state_referenced_locally
  client.setQueryData(circleOptions.queryKey, circle);
  // svelte-ignore state_referenced_locally
  client.setQueryData(headerOptions.queryKey, conversation);
  // svelte-ignore state_referenced_locally
  client.setQueryData(replyOptions.queryKey, {
    pages: [...pages],
    pageParams: Array.map(pages, () => replyOptions.initialPageParam),
  });
  setQueryClientContext(client);

  const circleQuery = createQuery(
    () => circleOptions,
    () => client,
  );
  const header = createQuery(
    () => headerOptions,
    () => client,
  );
  const replies = createInfiniteQuery(
    () => replyOptions,
    () => client,
  );
  const sources = [
    queryResources(header, ({ resources }) => [resources]),
    queryResources(replies, ({ pages: loaded }) => Array.map(loaded, ({ resources }) => resources)),
  ];
</script>

<div class="h-[600px] overflow-y-auto" style="overflow-y: auto" data-testid="viewer-scroller">
  <ViewerShell
    backendUrl={BACKEND_URL}
    circle={circleQuery.data}
    resources={sources}
    variant="conversation"
    title={header.data?.title}
    homeHref={STORY_HREF}
    start={STORY_START}
    navigate={storyNavigate}
  >
    <ViewerConversation
      conversation={header.data}
      failure={null}
      replies={includeReplies ? replies : null}
      {composer}
      {target}
      chatProvider={null}
      archived={false}
      onRetry={() => undefined}
    />
  </ViewerShell>
</div>
