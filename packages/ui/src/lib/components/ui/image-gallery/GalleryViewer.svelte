<script lang="ts">
  import type { Snippet } from "svelte";
  import type { GalleryItem, GalleryRequest } from "./types.ts";
  import Loader2 from "@lucide/svelte/icons/loader-2";
  import { m } from "@reintersect/copy/messages";
  import { Dialog } from "bits-ui";
  import { createGalleryViewer } from "./createGalleryViewer.svelte.ts";
  import GalleryControls from "./GalleryControls.svelte";
  import GalleryThumbnails from "./GalleryThumbnails.svelte";
  import { galleryPadding } from "./viewerOptions.ts";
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
  const documentSession = $derived(request.scope !== "images");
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
  const padding = $derived(galleryPadding(showCaption));
  const status = $derived.by(() => {
    if (!gallery.ready)
      return documentSession ? m.ui_gallery_opening_document() : m.ui_gallery_opening_image();
    if (!gallery.pending) return undefined;

    return gallery.activeImage?.document
      ? m.ui_gallery_rendering_page()
      : m.ui_gallery_loading_image();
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
      <Dialog.Title class="sr-only"
        >{documentSession ? m.ui_gallery_document_viewer_title() : m.ui_gallery_viewer_title()}</Dialog.Title
      >
      <Dialog.Description class="sr-only"
        >{documentSession
          ? m.ui_gallery_document_viewer_description()
          : m.ui_gallery_viewer_description()}</Dialog.Description
      >
      <div bind:this={container} tabindex="-1" class="image-gallery-container"></div>
      {#if status}
        <p class="sr-only" role="status">{status}</p>
      {/if}
      <p class="sr-only" aria-live="polite">
        {documentSession
          ? m.ui_gallery_page_position({ current: gallery.activeIndex + 1, total: images.length })
          : m.ui_gallery_position({ current: gallery.activeIndex + 1, total: images.length })}
      </p>
      <div
        class="image-gallery-spinner"
        data-visible={gallery.ready && gallery.uiVisible && gallery.pending}
        style:top={`calc(${padding.top}px + (100% - ${padding.top + padding.bottom}px) / 2)`}
        aria-hidden="true"
      >
        <Loader2 class="size-5 animate-spin motion-reduce:animate-none" />
      </div>
      <div class="image-gallery-chrome" data-ui={gallery.uiVisible ? "visible" : "hidden"}>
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
        {#if showCaption && gallery.activeImage?.alt}
          <p
            aria-hidden="true"
            class="image-gallery-caption"
            style:bottom={`calc(env(safe-area-inset-bottom, 0px) + ${images.length > 1 ? 88 : 16}px)`}
          >
            {gallery.activeImage.alt}
          </p>
        {/if}
        {#if gallery.ready}
          <GalleryThumbnails {images} activeKey={gallery.thumbnailKey} onselect={gallery.select} />
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
