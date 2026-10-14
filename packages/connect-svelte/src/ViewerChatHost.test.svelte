<script lang="ts">
  import type { ViewChatPage, ViewCircle, ViewConversation, ViewerAnchor } from "./types";
  import {
    createInfiniteQuery,
    createQuery,
    QueryClient,
    setQueryClientContext,
  } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import ViewerChat from "./ViewerChat.svelte";
  import ViewerChatConversation from "./ViewerChatConversation.svelte";
  import ViewerShell from "./ViewerShell.svelte";
  import { queryResources } from "./viewerContentStore.svelte";
  import { viewerChatQuery, viewerCircleQuery } from "./viewerQueries";
  import { STORY_HREF, STORY_START, storyNavigate } from "./viewerStoryFixtures";

  interface Props {
    circle: ViewCircle;
    pages: ReadonlyArray<ViewChatPage>;
    target: string | null;
    fetch: typeof globalThis.fetch;
    browser: boolean;
    archived?: boolean;
    conversation?: ViewConversation;
    restore?: ViewerAnchor | null;
  }

  const {
    circle,
    pages,
    target,
    fetch,
    browser,
    archived = false,
    conversation,
    restore = null,
  }: Props = $props();

  const BACKEND_URL = "https://api.test";

  const LINK = {
    apiUrl: "https://share.test/connect/conn_story/key_story/api",
    connectionId: "conn_story",
    key: "key_story",
  };

  const TABS = {
    current: "chat",
    chatHref: "/connect/conn_story/key_story",
    conversationsHref: "/connect/conn_story/key_story/conversations",
  } as const;

  // svelte-ignore state_referenced_locally
  const client = new QueryClient({ defaultOptions: { queries: { enabled: browser } } });
  // svelte-ignore state_referenced_locally
  const circleOptions = viewerCircleQuery({ ...LINK, fetch });
  // svelte-ignore state_referenced_locally
  const chatOptions = viewerChatQuery({
    ...LINK,
    fetch,
    around: target,
    conversation: conversation?.id ?? null,
  });

  // svelte-ignore state_referenced_locally
  client.setQueryData(circleOptions.queryKey, circle);
  // svelte-ignore state_referenced_locally
  client.setQueryData(chatOptions.queryKey, {
    pages: [...pages],
    pageParams: Array.map(pages, () => chatOptions.initialPageParam),
  });
  setQueryClientContext(client);

  const circleQuery = createQuery(
    () => circleOptions,
    () => client,
  );
  const chat = createInfiniteQuery(
    () => chatOptions,
    () => client,
  );
  const sources = [
    queryResources(chat, ({ pages: loaded }) => Array.map(loaded, ({ resources }) => resources)),
  ];
</script>

{#if conversation}
  <div class="h-[600px] overflow-y-auto" style="overflow-y: auto" data-testid="viewer-scroller">
    <ViewerShell
      backendUrl={BACKEND_URL}
      circle={circleQuery.data}
      resources={sources}
      variant="conversation"
      title={conversation.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      <ViewerChatConversation
        {conversation}
        failure={null}
        {chat}
        chatProvider="slack"
        {archived}
        onRetry={() => undefined}
      />
    </ViewerShell>
  </div>
{:else}
  <div class="flex h-[600px] flex-col" data-testid="viewer-frame">
    <ViewerShell
      backendUrl={BACKEND_URL}
      circle={circleQuery.data}
      resources={sources}
      variant="chat"
      tabs={TABS}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      <ViewerChat {chat} {target} {restore} chatProvider="slack" {archived} />
    </ViewerShell>
  </div>
{/if}
