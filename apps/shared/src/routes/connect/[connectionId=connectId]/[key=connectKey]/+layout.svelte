<script lang="ts">
  import type { Snippet } from "svelte";
  import ConnectViewerFrame from "$lib/connectViewer/ConnectViewerFrame.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<ConnectViewerFrame>{@render children()}</ConnectViewerFrame>
