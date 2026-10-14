<script lang="ts">
  import type { ViewerAnchor, ViewerChatTabs } from "@reintersect/connect-svelte/types";
  import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
  import ViewerError from "@reintersect/connect-svelte/components/ViewerError";
  import ViewerIndex from "@reintersect/connect-svelte/components/ViewerIndex";
  import ViewerInvalid from "@reintersect/connect-svelte/components/ViewerInvalid";
  import ViewerShell from "@reintersect/connect-svelte/components/ViewerShell";
  import { queryResources } from "@reintersect/connect-svelte/content";
  import { readViewerAnchor, writeViewerAnchor } from "@reintersect/connect-svelte/history";
  import { recordViewerOpen } from "@reintersect/connect-svelte/opened";
  import { viewerCircleQuery, viewerConversationsQuery } from "@reintersect/connect-svelte/queries";
  import { m } from "@reintersect/copy/messages";
  import { connectViewOpenedFrom } from "@reintersect/effect/schema/connectView";
  import {
    connectConversationPath,
    connectViewPath,
  } from "@reintersect/effect/schema/permalinkUrls";
  import { createInfiniteQuery, createQuery } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { onMount } from "svelte";
  import { MetaTags } from "svelte-meta-tags";
  import { enhance } from "$app/forms";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { connectTitleMeta } from "$lib/connectMeta";
  import { connectCircleOgPath } from "$lib/connectOg";
  import { shareOriginFor } from "$lib/serviceOrigins";
  import ConnectViewerGate from "./ConnectViewerGate.svelte";
  import { queryGateOutcome } from "./gate";
  import { connectViewerStartAction, viewerReturnTo } from "./links";
  import { viewerIndexMeta, viewerStateMeta } from "./meta";
  import { forgetViewerOpenedFrom } from "./openedFrom";
  import { isViewerGated, viewerPageFailure } from "./status";

  interface Props {
    view: ConnectViewPathOptions;
    apiUrl: string;
    backendUrl: string;
    pagePath: string;
    tabs?: ViewerChatTabs;
  }

  const { view, apiUrl, backendUrl, pagePath, tabs }: Props = $props();

  const openedFrom = connectViewOpenedFrom(page.url.searchParams);

  let restore = $state<ViewerAnchor | null>(null);

  const endpoint = $derived({ ...view, apiUrl, fetch });
  const circleQuery = createQuery(() => ({ ...viewerCircleQuery(endpoint), retryOnMount: false }));
  const conversationsQuery = createInfiniteQuery(() => ({
    ...viewerConversationsQuery({ ...endpoint, around: null }),
    retryOnMount: false,
  }));
  const resourceSources = [
    queryResources(conversationsQuery, ({ pages }) =>
      Array.map(pages, ({ resources }) => resources),
    ),
  ];

  const failure = $derived(viewerPageFailure([circleQuery, conversationsQuery]));
  const gateOutcome = $derived(
    isViewerGated(failure) ? queryGateOutcome([circleQuery, conversationsQuery]) : null,
  );
  const circleFailed = $derived(circleQuery.data === undefined && circleQuery.isError);
  const shareOrigin = $derived(shareOriginFor(page.url));
  const homeHref = $derived(connectViewPath(view));
  const start = $derived({ action: connectViewerStartAction(view), enhance });
  const meta = $derived.by(() => {
    if (failure === "invalid") {
      return viewerStateMeta({
        state: "linkInvalid",
        pagePath,
        imagePath: connectCircleOgPath(view),
        shareOrigin,
      });
    }

    return circleQuery.data === undefined
      ? connectTitleMeta(m.connect_viewer_load_failed())
      : viewerIndexMeta({ circle: circleQuery.data, view, shareOrigin });
  });

  const conversationHref = (postId: string) => connectConversationPath({ ...view, postId });

  onMount(() => {
    restore = readViewerAnchor(view.connectionId);
  });

  $effect(() => {
    if (gateOutcome !== null) return;

    void recordViewerOpen({
      apiUrl,
      fetch,
      kind: "circle",
      openedFrom,
    }).then(forgetViewerOpenedFrom);
  });
</script>

{#if gateOutcome}
  <ConnectViewerGate
    {view}
    {apiUrl}
    outcome={gateOutcome}
    returnTo={viewerReturnTo({ path: pagePath, openedFrom })}
    {pagePath}
    imagePath={connectCircleOgPath(view)}
  />
{:else}
  <MetaTags {...meta} />

  {#if failure === "invalid"}
    <ViewerInvalid />
  {:else if circleFailed}
    <ViewerError line={m.connect_viewer_load_failed()} onRetry={() => void circleQuery.refetch()} />
  {:else}
    <ViewerShell
      {backendUrl}
      circle={circleQuery.data}
      resources={resourceSources}
      variant="circle"
      {tabs}
      {homeHref}
      {start}
      navigate={goto}
    >
      <ViewerIndex
        conversations={conversationsQuery}
        {restore}
        {conversationHref}
        onAnchor={(anchor) => writeViewerAnchor(view.connectionId, anchor)}
      />
    </ViewerShell>
  {/if}
{/if}
