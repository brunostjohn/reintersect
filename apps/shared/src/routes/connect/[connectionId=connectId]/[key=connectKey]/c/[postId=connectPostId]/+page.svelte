<script lang="ts">
  import type { PageProps } from "./$types";
  import ViewerConversation from "@reintersect/connect-svelte/components/ViewerConversation";
  import ViewerInvalid from "@reintersect/connect-svelte/components/ViewerInvalid";
  import ViewerShell from "@reintersect/connect-svelte/components/ViewerShell";
  import { queryResources } from "@reintersect/connect-svelte/content";
  import { hasSlackPeer, isArchived } from "@reintersect/connect-svelte/identity";
  import { recordViewerOpen } from "@reintersect/connect-svelte/opened";
  import {
    viewerCircleQuery,
    viewerConversationQuery,
    viewerRepliesQuery,
  } from "@reintersect/connect-svelte/queries";
  import { m } from "@reintersect/copy/messages";
  import { connectViewOpenedFrom } from "@reintersect/effect/schema/connectView";
  import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
  import {
    parseVideoMomentSearch,
    stripVideoMomentSearch,
  } from "@reintersect/effect/schema/videoMoments";
  import { createInfiniteQuery, createQuery } from "@tanstack/svelte-query";
  import { Array, Option } from "effect";
  import { MetaTags } from "svelte-meta-tags";
  import { goto, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { connectTitleMeta } from "$lib/connectMeta";
  import { connectConversationOgPath } from "$lib/connectOg";
  import {
    connectConversationPagePath,
    connectStartUrl,
    viewerConversationTarget,
  } from "$lib/connectViewer/links";
  import { viewerConversationMeta, viewerStateMeta } from "$lib/connectViewer/meta";
  import { forgetViewerOpenedFrom } from "$lib/connectViewer/openedFrom";
  import { viewerPageFailure } from "$lib/connectViewer/status";
  import { Mounted } from "$lib/mounted.svelte";
  import { dashboardOrigin, shareOriginFor } from "$lib/serviceOrigins";

  const { data }: PageProps = $props();

  const openedFrom = connectViewOpenedFrom(page.url.searchParams);
  const mounted = new Mounted();

  const view = $derived({ connectionId: data.connectionId, key: data.key });
  const path = $derived({ ...view, postId: data.postId });
  const endpoint = $derived({ ...view, backendUrl: data.backendUrl, fetch });
  const circleQuery = createQuery(() => ({ ...viewerCircleQuery(endpoint), retryOnMount: false }));
  const conversationQuery = createQuery(() => ({
    ...viewerConversationQuery({ ...endpoint, postId: data.postId }),
    retryOnMount: false,
  }));
  const repliesQuery = createInfiniteQuery(() => ({
    ...viewerRepliesQuery({ ...endpoint, postId: data.postId, around: data.replyId }),
    retryOnMount: false,
  }));
  const resourceSources = [
    queryResources(conversationQuery, ({ resources }) => [resources]),
    queryResources(repliesQuery, ({ pages }) => Array.map(pages, ({ resources }) => resources)),
  ];

  const failure = $derived(viewerPageFailure([circleQuery, conversationQuery, repliesQuery]));
  const conversationFailure = $derived(viewerPageFailure([conversationQuery]));
  const circleFailed = $derived(circleQuery.data === undefined && circleQuery.isError);
  const archived = $derived(circleQuery.data !== undefined && isArchived(circleQuery.data));
  const slack = $derived(circleQuery.data !== undefined && hasSlackPeer(circleQuery.data));
  const target = $derived(viewerConversationTarget({ replyId: data.replyId, hash: page.url.hash }));
  const videoMoment = $derived(
    mounted.current ? Option.getOrNull(parseVideoMomentSearch(page.url.searchParams)) : null,
  );

  const shareOrigin = $derived(shareOriginFor(page.url));
  const homeHref = $derived(connectViewPath(view));
  const startHref = $derived(connectStartUrl({ ...view, dashboardOrigin: dashboardOrigin() }));
  const statePage = $derived({
    pagePath: connectConversationPagePath({ ...path, replyId: data.replyId }),
    imagePath: connectConversationOgPath({ ...path, replyId: Option.fromNullable(data.replyId) }),
    shareOrigin,
  });
  const meta = $derived.by(() => {
    if (failure === "invalid") return viewerStateMeta({ ...statePage, state: "linkInvalid" });
    if (conversationFailure === "missing") {
      return viewerStateMeta({ ...statePage, state: "conversationMissing" });
    }

    return conversationQuery.data === undefined
      ? connectTitleMeta(m.connect_viewer_conversation_load_failed())
      : viewerConversationMeta({
          circle: circleQuery.data,
          conversation: conversationQuery.data,
          replies: repliesQuery.data?.pages ?? [],
          path,
          replyId: data.replyId,
          shareOrigin,
        });
  });

  const clearVideoMoment = () => {
    const url = new URL(page.url);

    url.search = stripVideoMomentSearch(page.url.searchParams).toString();
    replaceState(url, page.state);
  };

  $effect(() => {
    void recordViewerOpen({
      backendUrl: data.backendUrl,
      fetch,
      link: view,
      kind: "conversation",
      postId: data.postId,
      openedFrom,
    }).then(forgetViewerOpenedFrom);
  });
</script>

<MetaTags {...meta} />

{#if failure === "invalid"}
  <ViewerInvalid />
{:else}
  <ViewerShell
    backendUrl={data.backendUrl}
    circle={circleQuery.data}
    {circleFailed}
    resources={resourceSources}
    variant="conversation"
    title={conversationQuery.isError ? null : conversationQuery.data?.title}
    {homeHref}
    {startHref}
    navigate={goto}
  >
    {#key data.postId}
      <ViewerConversation
        conversation={conversationQuery.data}
        failure={conversationFailure}
        replies={repliesQuery}
        {target}
        {slack}
        {archived}
        {videoMoment}
        onVideoMomentSeek={clearVideoMoment}
        onRetry={() => void conversationQuery.refetch()}
      />
    {/key}
  </ViewerShell>
{/if}
