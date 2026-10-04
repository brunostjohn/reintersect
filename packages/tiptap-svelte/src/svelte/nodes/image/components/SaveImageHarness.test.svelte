<script lang="ts">
  import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import type { RichContentActionRegistry } from "#svelte/richContentActions.ts";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import { setMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { setRichContentActionRegistry } from "#svelte/richContentActions.ts";
  import InteractiveImage from "./InteractiveImage.svelte";
  import StaticImage from "./StaticImage.svelte";

  interface Props {
    media: MediaAdapter;
    registry: RichContentActionRegistry;
    src: string;
    title: string;
    interactive?: boolean;
  }

  const { media, registry, src, title, interactive = false }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();
  // svelte-ignore state_referenced_locally
  setMediaAdapter(media);
  // svelte-ignore state_referenced_locally
  setRichContentActionRegistry(registry);

  onDestroy(() => queryClient.unmount());
</script>

{#if interactive}
  <InteractiveImage {src} {title} alt={null} />
{:else}
  <StaticImage {src} {title} alt={null} />
{/if}
