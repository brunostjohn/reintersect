<script lang="ts">
  import type { Snippet } from "svelte";
  import type { GalleryItem } from "./types.ts";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import X from "@lucide/svelte/icons/x";
  import ZoomIn from "@lucide/svelte/icons/zoom-in";
  import ZoomOut from "@lucide/svelte/icons/zoom-out";
  import { Button } from "#lib/components/ui/button/index.js";

  interface Props {
    image: GalleryItem | undefined;
    actions?: Snippet<[GalleryItem["key"]]>;
    index: number;
    count: number;
    zoomed: boolean;
    ready: boolean;
    onzoom: () => void;
    onclose: () => void;
    onselect: (index: number) => void;
  }

  const { image, actions, index, count, zoomed, ready, onzoom, onclose, onselect }: Props =
    $props();
</script>

<div class="image-gallery-header">
  <span class="pswp__counter image-gallery-count">{index + 1} / {count}</span>
  <div class="image-gallery-toolbar">
    <div class="image-gallery-tool-group">
      <Button
        variant="ghost"
        size="icon"
        class="size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5"
        aria-label="Zoom"
        aria-pressed={zoomed}
        title={zoomed ? "Zoom out" : "Zoom in"}
        disabled={!(ready && image) || image.failed || image.width <= 0 || image.height <= 0}
        onclick={onzoom}
      >
        {#if zoomed}
          <ZoomOut aria-hidden="true" />
        {:else}
          <ZoomIn aria-hidden="true" />
        {/if}
      </Button>
      {#if image}
        {@render actions?.(image.key)}
      {/if}
    </div>
    <Button
      variant="outline"
      size="icon"
      class="size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5"
      aria-label="Close"
      title="Close (Esc)"
      onclick={onclose}
      ><X aria-hidden="true" /></Button
    >
  </div>
</div>

{#if count > 1}
  <div class="image-gallery-navigation">
    <Button
      variant="outline"
      size="icon"
      class="size-11 [&_svg]:size-5"
      aria-label="Previous"
      title="Previous image"
      disabled={!ready}
      onclick={() => onselect((index - 1 + count) % count)}
      ><ChevronLeft aria-hidden="true" /></Button
    >
    <Button
      variant="outline"
      size="icon"
      class="size-11 [&_svg]:size-5"
      aria-label="Next"
      title="Next image"
      disabled={!ready}
      onclick={() => onselect((index + 1) % count)}
      ><ChevronRight aria-hidden="true" /></Button
    >
  </div>
{/if}
