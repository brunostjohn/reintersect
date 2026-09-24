<script lang="ts">
  import type { GalleryItem } from "./types.ts";
  import { galleryPlaceholder } from "./placeholder.ts";

  interface Props {
    images: readonly GalleryItem[];
    activeKey: GalleryItem["key"];
    onselect: (index: number) => void;
  }

  const { images, activeKey, onselect }: Props = $props();
</script>

{#if images.length > 1}
  <nav class="image-gallery-thumbnails" aria-label="Image thumbnails">
    {#each images as image, index (image.key)}
      {@const placeholder = galleryPlaceholder(image)}
      <button
        type="button"
        aria-label={`View image ${index + 1}${image.alt ? `: ${image.alt}` : ""}`}
        aria-current={image.key === activeKey ? "true" : undefined}
        onclick={() => onselect(index)}
        {@attach (element) => {
          if (image.key === activeKey) {
            element.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
          }
        }}
      >
        {#if placeholder?.startsWith("data:")}
          <img class="image-gallery-thumbnail-placeholder" src={placeholder} alt="">
        {/if}
        <img src={image.thumbnailSrc ?? image.src} alt="" loading="eager" draggable="false">
      </button>
    {/each}
  </nav>
{/if}
