<script lang="ts">
  import type { Snippet } from "svelte";
  import type { GalleryItem, GalleryRequest } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { Dialog } from "bits-ui";
  import { createGalleryViewer } from "./createGalleryViewer.svelte.ts";
  import GalleryControls from "./GalleryControls.svelte";
  import GalleryThumbnails from "./GalleryThumbnails.svelte";
  import "photoswipe/style.css";
  import "./gallery.css";

  interface Props {
    images: readonly GalleryItem[];
    request: GalleryRequest;
    onclose: () => void;
    onchange?: (index: number) => void;
    actions?: Snippet<[GalleryItem["key"]]>;
    showCaption?: boolean;
  }

  const { images, request, onclose, onchange, actions, showCaption = false }: Props = $props();

  let container = $state<HTMLDivElement | null>(null);
  const gallery = createGalleryViewer({
    get images() {
      return images;
    },
    get request() {
      return request;
    },
    get container() {
      return container;
    },
    get showCaption() {
      return showCaption;
    },
    onclose: () => onclose(),
    onchange: (index) => onchange?.(index),
  });
</script>

<Dialog.Root open onOpenChange={(open) => { if (!open) gallery.close(); }}>
  <Dialog.Portal>
    <Dialog.Content
      class="image-gallery-host"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        container?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={gallery.restoreFocus}
      onEscapeKeydown={(event) => { event.preventDefault(); gallery.close(); }}
    >
      <Dialog.Title class="sr-only">{m.ui_gallery_viewer_title()}</Dialog.Title>
      <Dialog.Description class="sr-only">{m.ui_gallery_viewer_description()}</Dialog.Description>
      <div bind:this={container} tabindex="-1" class="image-gallery-container"></div>
      {#if !gallery.ready}
        <div class="image-gallery-loading" role="status">{m.ui_gallery_opening_image()}</div>
      {/if}
      <p class="sr-only" aria-live="polite">
        {m.ui_gallery_position({ current: gallery.activeIndex + 1, total: images.length })}
      </p>
      <GalleryControls
        image={gallery.activeImage}
        {actions}
        index={gallery.activeIndex}
        count={images.length}
        zoomed={gallery.zoomed}
        ready={gallery.ready}
        onzoom={gallery.toggleZoom}
        onclose={gallery.close}
        onselect={gallery.select}
      />
      {#if gallery.ready}
        {#if showCaption && gallery.activeImage?.alt}
          <p
            aria-hidden="true"
            class="image-gallery-caption"
            style:bottom={`calc(env(safe-area-inset-bottom, 0px) + ${images.length > 1 ? 88 : 16}px)`}
          >
            {gallery.activeImage.alt}
          </p>
        {/if}
        <GalleryThumbnails {images} activeKey={gallery.thumbnailKey} onselect={gallery.select} />
      {/if}
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
