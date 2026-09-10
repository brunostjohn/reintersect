<script lang="ts">
  import type { ImageGallery } from "./context.svelte.ts";
  import { GalleryViewer } from "@reintersect/ui/image-gallery";
  import { onDestroy } from "svelte";
  import GalleryActions from "./GalleryActions.svelte";

  interface Props {
    gallery: ImageGallery;
  }

  const { gallery }: Props = $props();

  onDestroy(() => gallery.close());
</script>

{#if gallery.request}
  {@const request = gallery.request}
  <GalleryViewer images={gallery.images} {request} onclose={() => gallery.close()}>
    {#snippet actions(key)}
      <GalleryActions
        image={gallery.images.find((image) => image.key === key)}
        source={request.source}
      />
    {/snippet}
  </GalleryViewer>
{/if}
