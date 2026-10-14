<script lang="ts">
  import type { PageProps } from "./$types";
  import { connectConversationsPath } from "@reintersect/effect/schema/permalinkUrls";
  import ConnectViewerIndex from "$lib/connectViewer/ConnectViewerIndex.svelte";
  import { viewerTabs } from "$lib/connectViewer/surface";

  const { data }: PageProps = $props();

  const view = $derived({ connectionId: data.connectionId, key: data.key });
</script>

<ConnectViewerIndex
  {view}
  apiUrl={data.apiUrl}
  backendUrl={data.backendUrl}
  pagePath={connectConversationsPath(view)}
  tabs={viewerTabs({ view, current: "conversations" })}
/>
