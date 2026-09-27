<script lang="ts">
  import type { Snippet } from "svelte";
  import type { GalleryItem } from "./types.ts";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import X from "@lucide/svelte/icons/x";
  import ZoomIn from "@lucide/svelte/icons/zoom-in";
  import ZoomOut from "@lucide/svelte/icons/zoom-out";
  import { m } from "@reintersect/copy/messages";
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

  const zoomable = $derived(
    ready &&
      image !== undefined &&
      !image.failed &&
      image.content !== "dom" &&
      image.src !== "" &&
      image.width > 0 &&
      image.height > 0,
  );
</script>

<div class="image-gallery-header">
  <span class="pswp__counter image-gallery-count"
    >{#if image?.document}
      {m.ui_gallery_page_position({ current: index + 1, total: count })}
    {:else}
      {`${index + 1} / ${count}`}
    {/if}</span
  >
  <div class="image-gallery-toolbar">
    <div class="image-gallery-tool-group">
      <Button
        variant="ghost"
        size="icon"
        class="size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5"
        aria-label={m.ui_gallery_zoom()}
        aria-pressed={zoomed}
        title={zoomed ? m.ui_gallery_zoom_out() : m.ui_gallery_zoom_in()}
        disabled={!zoomable}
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
      aria-label={m.common_actions_close()}
      title={m.ui_gallery_close_hint()}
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
      aria-label={m.common_actions_previous()}
      title={image?.document ? m.ui_gallery_previous_page() : m.ui_gallery_previous_image()}
      disabled={!ready}
      onclick={() => onselect((index - 1 + count) % count)}
      ><ChevronLeft aria-hidden="true" /></Button
    >
    <Button
      variant="outline"
      size="icon"
      class="size-11 [&_svg]:size-5"
      aria-label={m.common_actions_next()}
      title={image?.document ? m.ui_gallery_next_page() : m.ui_gallery_next_image()}
      disabled={!ready}
      onclick={() => onselect((index + 1) % count)}
      ><ChevronRight aria-hidden="true" /></Button
    >
  </div>
{/if}
