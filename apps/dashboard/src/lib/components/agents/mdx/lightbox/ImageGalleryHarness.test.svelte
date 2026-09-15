<script lang="ts">
  import type { AgentGalleryImage } from "./types";
  import ImageGallery from "./ImageGallery.svelte";

  interface Props {
    images: readonly (AgentGalleryImage & { id: string })[];
  }

  const { images }: Props = $props();
</script>

<ImageGallery>
  {#snippet children(gallery)}
    {#each images as image (image.id)}
      <button type="button" aria-label={`Open ${image.id}`} {@attach gallery.attach(() => image)}>
        <img src={image.src} alt={image.alt}>
      </button>
    {/each}
  {/snippet}
</ImageGallery>
