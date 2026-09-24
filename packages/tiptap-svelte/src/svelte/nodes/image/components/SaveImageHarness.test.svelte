<script lang="ts">
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import type { RichContentActionRegistry } from "#svelte/richContentActions.ts";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy, setContext } from "svelte";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { setRichContentActionRegistry } from "#svelte/richContentActions.ts";
  import InteractiveImage from "./InteractiveImage.svelte";
  import StaticImage from "./StaticImage.svelte";

  interface Props {
    uploadProvider: UploadProviderContext;
    registry: RichContentActionRegistry;
    src: string;
    title: string;
    interactive?: boolean;
  }

  const { uploadProvider, registry, src, title, interactive = false }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();
  // svelte-ignore state_referenced_locally
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, uploadProvider);
  // svelte-ignore state_referenced_locally
  setRichContentActionRegistry(registry);

  onDestroy(() => queryClient.unmount());
</script>

{#if interactive}
  <InteractiveImage {src} {title} alt={null} />
{:else}
  <StaticImage {src} {title} alt={null} />
{/if}
