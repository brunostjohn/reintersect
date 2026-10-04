<script lang="ts">
  import type { Snippet } from "svelte";
  import { provideServerFaces } from "@reintersect/ui/serverFaces";
  import ConnectViewerFrame from "$lib/connectViewer/ConnectViewerFrame.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  provideServerFaces();
</script>

<ConnectViewerFrame>{@render children()}</ConnectViewerFrame>
