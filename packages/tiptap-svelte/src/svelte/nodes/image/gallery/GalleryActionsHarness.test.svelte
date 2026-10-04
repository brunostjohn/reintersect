<script lang="ts">
  import type { FilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import type { GalleryItem } from "./types.ts";
  import { setFilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import { setMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import GalleryActions from "./GalleryActions.svelte";

  interface Props {
    media: MediaAdapter;
    image: GalleryItem;
    analytics?: FilePreviewAnalytics;
  }

  const { media, image, analytics }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();
  // svelte-ignore state_referenced_locally
  setMediaAdapter(media);
  // svelte-ignore state_referenced_locally
  if (analytics) setFilePreviewAnalytics(analytics);

  onDestroy(() => queryClient.unmount());
</script>

<GalleryActions {image} source="read_only" />
