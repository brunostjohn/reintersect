<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type {
    FilePreviewFile,
    FilePreviewGallery,
    FilePreviewSource,
    FilePreviewVariant,
  } from "#lib/components/ui/file-preview/types.js";
  import { Effect } from "effect";
  import { onDestroy, untrack } from "svelte";
  import {
    getFilePreviewAnalytics,
    reportFilePreviewOutcome,
  } from "#lib/components/ui/file-preview/analytics.js";
  import { presentationFormat } from "#lib/components/ui/file-preview/documentFormat.js";
  import { documentGalleryAttachment } from "#lib/components/ui/file-preview/documentGalleryAttachment.svelte.js";
  import { FilePreviewDecodeError } from "#lib/components/ui/file-preview/errors.js";
  import { AUTO_LOAD_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
  import { mountPresentationSlide } from "#lib/components/ui/file-preview/loaders/presentation.js";
  import { PresentationSlides } from "#lib/components/ui/file-preview/loaders/presentationSlides.svelte.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import DocumentCard from "./DocumentCard.svelte";

  interface Props {
    file: FilePreviewFile;
    source: FilePreviewSource;
    live: boolean;
    gallery?: FilePreviewGallery;
    actions?: Snippet;
    class?: string;
    variant?: FilePreviewVariant;
  }

  const { file, source, live, gallery, actions, class: className, variant }: Props = $props();

  const analytics = getFilePreviewAnalytics();

  const slides = untrack(
    () => new PresentationSlides({ urls: file.urls, fileName: file.fileName }),
  );

  const loader = new PreviewLoader<{ slideCount: number }>({
    key: untrack(() => file.urls.inline),
    kind: "presentation",
    size: () => file.size,
    maxAutoBytes: AUTO_LOAD_MAX_BYTES,
    live: () => live,
    source: untrack(() => source),
    peek: () => (slides.slideCount === undefined ? undefined : { slideCount: slides.slideCount }),
    load: () =>
      presentationFormat(file) === "unsupported"
        ? Effect.fail(new FilePreviewDecodeError())
        : slides.load(),
  });

  let boxWidth = $state(0);
  const scale = $derived(slides.size ? boxWidth / slides.size.width : 0);

  const galleryAttachment = $derived(
    gallery &&
      documentGalleryAttachment({
        gallery,
        pages: slides,
        meta: {
          fileId: file.id,
          fileName: file.fileName,
          kind: "presentation",
          openUrl: file.urls.inline,
        },
        options: { motion: variant === undefined || variant === "card" ? "zoom" : "settle" },
      }),
  );

  const attachment: Attachment<HTMLElement> = (element) => {
    const cleanups = [loader.viewport(element), galleryAttachment?.(element)];

    return () => {
      for (const cleanup of cleanups) cleanup?.();
    };
  };

  const measureBox: Attachment<HTMLElement> = (element) => {
    const observer = new ResizeObserver(([entry]) => {
      boxWidth = entry?.contentRect.width ?? 0;
    });
    observer.observe(element);
    return () => observer.disconnect();
  };

  const open = () => {
    if (!gallery) return;

    reportFilePreviewOutcome(analytics, {
      event: "file_preview_opened",
      properties: { kind: "presentation", source, trigger: "click" },
    });
  };

  onDestroy(() => slides.dispose());
</script>

{#snippet snapshot()}
  {#if slides.deck && slides.size}
    <div
      class="relative w-full overflow-hidden bg-background"
      style:aspect-ratio="{slides.size.width} / {slides.size.height}"
      {@attach measureBox}
    >
      <div
        data-gallery-snapshot
        class="absolute top-0 left-0 origin-top-left"
        style:width="{slides.size.width}px"
        style:height="{slides.size.height}px"
        style:--slide-scale={scale}
        style:transform="scale(var(--slide-scale))"
        {@attach mountPresentationSlide({ deck: slides.deck, index: 0 })}
      ></div>
    </div>
  {/if}
{/snippet}

<DocumentCard
  fileName={file.fileName}
  mimeType={file.mimeType}
  kindLabel="Presentation"
  size={file.size}
  pageCount={slides.slideCount}
  state={loader.state.status}
  interactive={live}
  {snapshot}
  {actions}
  onopen={open}
  onpreview={() => loader.request("click")}
  {attachment}
  blurhash={file.blurhash}
  sizing={slides.size ? "content" : "fill"}
  class={className}
  {variant}
/>
