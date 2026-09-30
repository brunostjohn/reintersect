<script lang="ts">
  import type { RecapSummaryView } from "@reintersect/recap-svelte";
  import type { PageProps } from "./$types";
  import GuestRecapView from "@reintersect/recap-svelte/components/GuestRecapView";
  import { apolloRecapImages, PLAIN_RECAP_IMAGES } from "@reintersect/recap-svelte/images";
  import { createQuery } from "@tanstack/svelte-query";
  import { onMount, untrack } from "svelte";
  import { MetaTags } from "svelte-meta-tags";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import RecapStateView from "$lib/RecapStateView.svelte";
  import {
    recapChromeQueryOptions,
    recapErrorKind,
    recapStateStatus,
    SharedRecapState,
  } from "$lib/recapChrome";
  import { recapMetaTags } from "$lib/recapMeta";
  import { recapOpenUrl, recordRecapOpen } from "$lib/recapOpen";
  import { readRecapView, recapViewUrl } from "$lib/recapPermalink";
  import WorkspaceBanner from "$lib/workspaceBanner/WorkspaceBanner.svelte";

  const UNREACHABLE = SharedRecapState.Unavailable({ reason: "unreachable" });

  const { data }: PageProps = $props();

  let summaryView = $state<RecapSummaryView>("all");

  const list = $derived({ backendUrl: data.backendUrl, token: page.params.id ?? "", fetch });
  const chrome = createQuery(() => recapChromeQueryOptions(list));
  const recapState = $derived(chrome.data ?? UNREACHABLE);
  const recap = $derived(recapState._tag === "Ready" ? recapState.recap : null);
  const ready = $derived(recap !== null);
  const errorKind = $derived(recapErrorKind(recapState));
  const meta = $derived(recap === null ? null : recapMetaTags({ recap, pageUrl: data.pageUrl }));

  const images = $derived(
    data.imagesOrigin === null ? PLAIN_RECAP_IMAGES : apolloRecapImages(data.imagesOrigin),
  );

  const changeView = (view: RecapSummaryView) =>
    replaceState(recapViewUrl(new URL(location.href), view), page.state);

  onMount(() => {
    summaryView = readRecapView(page.url);
  });

  $effect(() => {
    if (!ready) return;

    untrack(() => recordRecapOpen(recapOpenUrl(list)));
  });
</script>

{#if recap || errorKind === "notReady"}
  <WorkspaceBanner surface="recap" token={list.token} />
{/if}

{#if recap}
  {#if meta}
    <MetaTags {...meta} />
  {/if}

  <GuestRecapView {recap} {images} view={summaryView} onViewChange={changeView} />
{:else if errorKind}
  <RecapStateView
    kind={errorKind}
    status={recapStateStatus(recapState)}
    token={page.params.id}
    origin={data.shareOrigin}
    path={page.url.pathname}
    search={page.url.search}
  />
{/if}
