<script lang="ts">
  import type { RecapSummaryView } from "@reintersect/recap-svelte";
  import type { PageProps } from "./$types";
  import ViewerError from "@reintersect/connect-svelte/components/ViewerError";
  import ViewerInvalid from "@reintersect/connect-svelte/components/ViewerInvalid";
  import { recordViewerOpen } from "@reintersect/connect-svelte/opened";
  import { viewerCallRecapQuery } from "@reintersect/connect-svelte/queries";
  import { m } from "@reintersect/copy/messages";
  import { connectViewOpenedFrom } from "@reintersect/effect/schema/connectView";
  import {
    connectCallRecapPath,
    connectCallRecapUrl,
    connectConversationPath,
  } from "@reintersect/effect/schema/permalinkUrls";
  import GuestRecapFrame from "@reintersect/recap-svelte/components/GuestRecapFrame";
  import GuestRecapView from "@reintersect/recap-svelte/components/GuestRecapView";
  import { apolloRecapImages, PLAIN_RECAP_IMAGES } from "@reintersect/recap-svelte/images";
  import { createQuery } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { MetaTags } from "svelte-meta-tags";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { connectTitleMeta } from "$lib/connectMeta";
  import { connectCallOgPath } from "$lib/connectOg";
  import ConnectViewerGate from "$lib/connectViewer/ConnectViewerGate.svelte";
  import { queryGateOutcome } from "$lib/connectViewer/gate";
  import { viewerReturnTo } from "$lib/connectViewer/links";
  import { viewerStateMeta } from "$lib/connectViewer/meta";
  import { forgetViewerOpenedFrom } from "$lib/connectViewer/openedFrom";
  import { isViewerGated, viewerPageFailure } from "$lib/connectViewer/status";
  import { recapMetaTags } from "$lib/recapMeta";
  import { readRecapView, recapViewUrl } from "$lib/recapPermalink";
  import { shareOriginFor } from "$lib/serviceOrigins";

  const { data }: PageProps = $props();

  const openedFrom = connectViewOpenedFrom(page.url.searchParams);

  let summaryView = $state<RecapSummaryView>("all");

  const view = $derived({ connectionId: data.connectionId, key: data.key });
  const path = $derived({ ...view, postId: data.postId, callId: data.callId });
  const recapQuery = createQuery(() => ({
    ...viewerCallRecapQuery({ ...path, apiUrl: data.apiUrl, fetch }),
    retryOnMount: false,
  }));

  const recap = $derived(recapQuery.data);
  const failure = $derived(viewerPageFailure([recapQuery]));
  const gateOutcome = $derived(isViewerGated(failure) ? queryGateOutcome([recapQuery]) : null);
  const images = $derived(
    data.imagesOrigin === null ? PLAIN_RECAP_IMAGES : apolloRecapImages(data.imagesOrigin),
  );
  const shareOrigin = $derived(shareOriginFor(page.url));
  const conversationHref = $derived(connectConversationPath({ ...view, postId: data.postId }));
  const statePage = $derived({
    pagePath: connectCallRecapPath(path),
    imagePath: connectCallOgPath(path),
    shareOrigin,
  });
  const meta = $derived.by(() => {
    if (failure === "invalid") return viewerStateMeta({ ...statePage, state: "linkInvalid" });
    if (failure === "missing") return viewerStateMeta({ ...statePage, state: "callMissing" });

    return recap === undefined
      ? connectTitleMeta(m.connect_viewer_call_load_failed())
      : recapMetaTags({ recap, pageUrl: connectCallRecapUrl({ ...path, shareUrl: shareOrigin }) });
  });

  const changeView = (next: RecapSummaryView) =>
    replaceState(recapViewUrl(new URL(location.href), next), page.state);

  onMount(() => {
    summaryView = readRecapView(page.url);
  });

  $effect(() => {
    if (gateOutcome !== null) return;

    void recordViewerOpen({
      apiUrl: data.apiUrl,
      fetch,
      kind: "call",
      postId: data.postId,
      callId: data.callId,
      openedFrom,
    }).then(forgetViewerOpenedFrom);
  });
</script>

<svelte:head>
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#09090b">
</svelte:head>

{#if !gateOutcome}
  <MetaTags {...meta} />
{/if}

{#if recap && !gateOutcome}
  <GuestRecapView {recap} {images} view={summaryView} onViewChange={changeView} />
{:else}
  <GuestRecapFrame column>
    <div class="mx-auto flex w-full max-w-[46rem] flex-col px-4 pt-8 sm:px-6">
      {#if gateOutcome}
        <ConnectViewerGate
          {view}
          apiUrl={data.apiUrl}
          outcome={gateOutcome}
          returnTo={viewerReturnTo({ path: statePage.pagePath, openedFrom })}
          pagePath={statePage.pagePath}
          imagePath={statePage.imagePath}
        />
      {:else if failure === "invalid"}
        <ViewerInvalid />
      {:else if failure === "missing"}
        <section
          class="flex flex-col items-center gap-3 py-12 text-center sm:py-16"
          data-testid="connect-viewer-call-missing"
        >
          <h1 class="max-w-sm text-balance text-lg font-semibold tracking-tight">
            {m.connect_viewer_call_missing()}
          </h1>
          <a
            href={conversationHref}
            class="rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {m.calls_recap_back_to_conversation()}
          </a>
        </section>
      {:else if failure === "failed"}
        <ViewerError
          line={m.connect_viewer_call_load_failed()}
          onRetry={() => void recapQuery.refetch()}
        />
      {/if}
    </div>
  </GuestRecapFrame>
{/if}
