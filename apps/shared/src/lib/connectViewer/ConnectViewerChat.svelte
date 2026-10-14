<script lang="ts">
  import type { ViewerAnchor, ViewSurface } from "@reintersect/connect-svelte/types";
  import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
  import ViewerChat from "@reintersect/connect-svelte/components/ViewerChat";
  import ViewerInvalid from "@reintersect/connect-svelte/components/ViewerInvalid";
  import ViewerShell from "@reintersect/connect-svelte/components/ViewerShell";
  import { queryResources } from "@reintersect/connect-svelte/content";
  import { readViewerAnchor, writeViewerAnchor } from "@reintersect/connect-svelte/history";
  import { isArchived, viewerChatProvider } from "@reintersect/connect-svelte/identity";
  import { recordViewerOpen } from "@reintersect/connect-svelte/opened";
  import { viewerChatQuery, viewerCircleQuery } from "@reintersect/connect-svelte/queries";
  import { m } from "@reintersect/copy/messages";
  import { connectViewOpenedFrom } from "@reintersect/effect/schema/connectView";
  import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
  import { parseVideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
  import { createInfiniteQuery, createQuery } from "@tanstack/svelte-query";
  import { Array, Option } from "effect";
  import { MetaTags } from "svelte-meta-tags";
  import { enhance } from "$app/forms";
  import { afterNavigate, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { connectTitleMeta } from "$lib/connectMeta";
  import { connectCircleOgPath } from "$lib/connectOg";
  import { Mounted } from "$lib/mounted.svelte";
  import { shareOriginFor } from "$lib/serviceOrigins";
  import ConnectViewerGate from "./ConnectViewerGate.svelte";
  import { queryGateOutcome } from "./gate";
  import { connectMessagePagePath, connectViewerStartAction, viewerReturnTo } from "./links";
  import { viewerChatMeta, viewerStateMeta } from "./meta";
  import { forgetViewerOpenedFrom } from "./openedFrom";
  import { isViewerGated, viewerPageFailure } from "./status";
  import { viewerLinkedChatTabs, viewerTabs } from "./surface";
  import { clearViewerVideoMoment } from "./videoMoment";

  interface Props {
    view: ConnectViewPathOptions;
    apiUrl: string;
    backendUrl: string;
    messageId: string | null;
    surface: ViewSurface;
  }

  const { view, apiUrl, backendUrl, messageId, surface }: Props = $props();

  const STATE_CLASS = "mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto px-4 sm:px-6";

  const openedFrom = connectViewOpenedFrom(page.url.searchParams);
  const mounted = new Mounted();

  let restore = $state<ViewerAnchor | null>(null);

  const endpoint = $derived({ ...view, apiUrl, fetch });
  const circleQuery = createQuery(() => ({ ...viewerCircleQuery(endpoint), retryOnMount: false }));
  const chatQuery = createInfiniteQuery(() => ({
    ...viewerChatQuery({ ...endpoint, around: messageId, conversation: null }),
    retryOnMount: false,
  }));
  const resourceSources = [
    queryResources(chatQuery, ({ pages }) => Array.map(pages, ({ resources }) => resources)),
  ];

  const failure = $derived(viewerPageFailure([circleQuery, chatQuery]));
  const gateOutcome = $derived(
    isViewerGated(failure) ? queryGateOutcome([circleQuery, chatQuery]) : null,
  );
  const archived = $derived(circleQuery.data !== undefined && isArchived(circleQuery.data));
  const chatProvider = $derived(
    circleQuery.data === undefined ? null : viewerChatProvider(circleQuery.data),
  );
  const videoMoment = $derived(
    mounted.current ? Option.getOrNull(parseVideoMomentSearch(page.url.searchParams)) : null,
  );
  const shareOrigin = $derived(shareOriginFor(page.url));
  const homeHref = $derived(connectViewPath(view));
  const pagePath = $derived(connectMessagePagePath({ ...view, messageId }));
  const start = $derived({ action: connectViewerStartAction(view), enhance });
  const tabs = $derived(
    surface === "chat"
      ? viewerTabs({ view, current: "chat" })
      : viewerLinkedChatTabs({ view, messageId }),
  );
  const meta = $derived.by(() => {
    if (failure === "invalid") {
      return viewerStateMeta({
        state: "linkInvalid",
        pagePath: homeHref,
        imagePath: connectCircleOgPath(view),
        shareOrigin,
      });
    }

    return circleQuery.data === undefined
      ? connectTitleMeta(m.connect_viewer_load_failed())
      : viewerChatMeta({
          circle: circleQuery.data,
          view,
          shareOrigin,
          chat: chatQuery.data?.pages ?? [],
          messageId,
        });
  });

  afterNavigate(() => {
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
  <div class={STATE_CLASS}>
    <ConnectViewerGate
      {view}
      {apiUrl}
      outcome={gateOutcome}
      returnTo={viewerReturnTo({ path: pagePath, openedFrom })}
      {pagePath}
      imagePath={connectCircleOgPath(view)}
    />
  </div>
{:else}
  <MetaTags {...meta} />

  {#if failure === "invalid"}
    <div class={STATE_CLASS}><ViewerInvalid /></div>
  {:else}
    <ViewerShell
      {backendUrl}
      circle={circleQuery.data}
      resources={resourceSources}
      variant="chat"
      {tabs}
      {homeHref}
      {start}
      navigate={goto}
    >
      {#key messageId}
        <ViewerChat
          chat={chatQuery}
          target={messageId}
          {restore}
          {chatProvider}
          {archived}
          {videoMoment}
          onVideoMomentSeek={clearViewerVideoMoment}
          onAnchor={(anchor) => writeViewerAnchor(view.connectionId, anchor)}
        />
      {/key}
    </ViewerShell>
  {/if}
{/if}
