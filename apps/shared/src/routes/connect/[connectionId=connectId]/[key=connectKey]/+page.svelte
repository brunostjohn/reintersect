<script lang="ts">
  import type { PageProps } from "./$types";
  import { viewerCircleQuery } from "@reintersect/connect-svelte/queries";
  import { createQuery } from "@tanstack/svelte-query";
  import ConnectViewerChat from "$lib/connectViewer/ConnectViewerChat.svelte";
  import ConnectViewerIndex from "$lib/connectViewer/ConnectViewerIndex.svelte";
  import { connectMessagePagePath } from "$lib/connectViewer/links";
  import { viewerPageSurface, viewerSurface } from "$lib/connectViewer/surface";

  const { data }: PageProps = $props();

  const view = $derived({ connectionId: data.connectionId, key: data.key });
  const circleQuery = createQuery(() => ({
    ...viewerCircleQuery({ ...view, apiUrl: data.apiUrl, fetch }),
    retryOnMount: false,
  }));
  const surface = $derived(
    viewerPageSurface({ circle: circleQuery.data, messageId: data.messageId }),
  );
</script>

{#if surface === "chat"}
  <ConnectViewerChat
    {view}
    apiUrl={data.apiUrl}
    backendUrl={data.backendUrl}
    messageId={data.messageId}
    surface={viewerSurface(circleQuery.data)}
  />
{:else}
  <ConnectViewerIndex
    {view}
    apiUrl={data.apiUrl}
    backendUrl={data.backendUrl}
    pagePath={connectMessagePagePath({ ...view, messageId: data.messageId })}
  />
{/if}
