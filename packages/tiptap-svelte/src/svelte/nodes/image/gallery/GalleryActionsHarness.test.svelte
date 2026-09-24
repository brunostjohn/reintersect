<script lang="ts">
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import type { GalleryItem } from "./types.ts";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy, setContext } from "svelte";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import GalleryActions from "./GalleryActions.svelte";

  interface Props {
    uploadProvider: UploadProviderContext;
    image: GalleryItem;
  }

  const { uploadProvider, image }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();
  // svelte-ignore state_referenced_locally
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, uploadProvider);

  onDestroy(() => queryClient.unmount());
</script>

<GalleryActions {image} source="read_only" />
