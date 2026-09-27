<script lang="ts">
  import type { FilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import type { GalleryItem } from "./types.ts";
  import { setFilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy, setContext } from "svelte";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import GalleryActions from "./GalleryActions.svelte";

  interface Props {
    uploadProvider: UploadProviderContext;
    image: GalleryItem;
    analytics?: FilePreviewAnalytics;
  }

  const { uploadProvider, image, analytics }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();
  // svelte-ignore state_referenced_locally
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, uploadProvider);
  // svelte-ignore state_referenced_locally
  if (analytics) setFilePreviewAnalytics(analytics);

  onDestroy(() => queryClient.unmount());
</script>

<GalleryActions {image} source="read_only" />
