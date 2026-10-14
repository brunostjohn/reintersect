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
  import { documentGalleryAttachment } from "#lib/components/ui/file-preview/documentGalleryAttachment.svelte.js";
  import {
    AUTO_LOAD_MAX_BYTES,
    CLICK_LOAD_MAX_BYTES,
    SNAPSHOT_MAX_WIDTH,
  } from "#lib/components/ui/file-preview/limits.js";
  import { DocumentPages } from "#lib/components/ui/file-preview/loaders/documentPages.svelte.js";
  import { rasterizePdfPage } from "#lib/components/ui/file-preview/loaders/pdfRaster.js";
  import {
    snapshotFor,
    storeSnapshot,
  } from "#lib/components/ui/file-preview/loaders/snapshotCache.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import { cn } from "#lib/utils.js";
  import DocumentCard from "./DocumentCard.svelte";

  interface Props {
    file: FilePreviewFile;
    source: FilePreviewSource;
    live: boolean;
    gallery?: FilePreviewGallery;
    actions?: Snippet;
    kind?: "pdf" | "iwork";
    kindLabel?: string;
    class?: string;
    variant?: FilePreviewVariant;
  }

  const {
    file,
    source,
    live,
    gallery,
    actions,
    kind = "pdf",
    kindLabel = "PDF",
    class: className,
    variant,
  }: Props = $props();

  const analytics = getFilePreviewAnalytics();

  const snapshotKey = untrack(() => file.urls.inline);
  const pages = untrack(
    () =>
      new DocumentPages({
        urls: file.urls,
        fileName: file.fileName,
        pageCount: file.pageCount,
        renderedPageCount: file.renderedPageCount,
      }),
  );

  let thumbnailStatus = $state<"loading" | "loaded" | "failed">("loading");
  const thumbnailUsable = $derived(
    file.urls.thumbnail !== undefined && thumbnailStatus !== "failed",
  );

  const loader = new PreviewLoader<{ snapshot: string; pageCount?: number }>({
    key: `${untrack(() => kind)}:${snapshotKey}`,
    kind: untrack(() => kind),
    size: () => file.size,
    maxAutoBytes: AUTO_LOAD_MAX_BYTES,
    live: () => live && !thumbnailUsable,
    source: untrack(() => source),
    peek: () => {
      const snapshot = snapshotFor(snapshotKey);
      return snapshot === undefined ? undefined : { snapshot };
    },
    load: () =>
      pages.withDocument(CLICK_LOAD_MAX_BYTES, (pdf) =>
        rasterizePdfPage({ pdf, page: 1, targetWidth: SNAPSHOT_MAX_WIDTH }).pipe(
          Effect.map(({ blob }) => ({
            snapshot: storeSnapshot(snapshotKey, blob),
            pageCount: pdf.numPages,
          })),
        ),
      ),
  });

  const status = $derived.by(() => {
    if (thumbnailUsable && thumbnailStatus === "loaded") return "ready";
    if (loader.state.status === "ready") return "ready";
    if (thumbnailUsable) return "idle";

    return loader.state.status;
  });
  const pageCount = $derived(
    file.pageCount ??
      pages.pageCount ??
      (loader.state.status === "ready" ? loader.state.value.pageCount : undefined),
  );
  const interactive = $derived(live && gallery !== undefined);

  const galleryAttachment = $derived(
    gallery && live
      ? documentGalleryAttachment({
          gallery,
          pages,
          meta: { fileId: file.id, fileName: file.fileName, kind, openUrl: file.urls.inline },
          options: { motion: variant === undefined || variant === "card" ? "zoom" : "settle" },
        })
      : undefined,
  );

  const attachment: Attachment<HTMLElement> = (element) => {
    const cleanups = [loader.viewport(element), galleryAttachment?.(element)];

    return () => {
      for (const cleanup of cleanups) cleanup?.();
    };
  };

  const captureSnapshot = ({ currentTarget }: Event & { currentTarget: EventTarget & Element }) => {
    if (!(currentTarget instanceof HTMLImageElement)) return;

    pages.usePlaceholder({
      src: currentTarget.currentSrc || currentTarget.src,
      width: currentTarget.naturalWidth,
      height: currentTarget.naturalHeight,
    });
  };

  const open = () =>
    reportFilePreviewOutcome(analytics, {
      event: "file_preview_opened",
      properties: { kind, source, trigger: "click" },
    });

  onDestroy(() => pages.dispose());
</script>

{#snippet snapshot()}
  {#if thumbnailUsable}
    <img
      src={file.urls.thumbnail}
      srcset={file.urls.thumbnailSrcSet}
      sizes="(min-width: 30rem) 28rem, 100vw"
      alt=""
      class={cn("size-full object-cover object-top", thumbnailStatus !== "loaded" && "opacity-0")}
      onload={(event) => {
        thumbnailStatus = "loaded";
        captureSnapshot(event);
      }}
      onerror={() => (thumbnailStatus = "failed")}
    >
  {:else if loader.state.status === "ready"}
    <img
      src={loader.state.value.snapshot}
      alt=""
      class="size-full object-cover object-top"
      onload={captureSnapshot}
    >
  {/if}
{/snippet}

<DocumentCard
  fileName={file.fileName}
  mimeType={file.mimeType}
  {kindLabel}
  size={file.size}
  {pageCount}
  state={status}
  {interactive}
  {snapshot}
  {actions}
  onopen={open}
  onpreview={() => loader.request("click")}
  {attachment}
  blurhash={file.blurhash}
  class={className}
  {variant}
/>
