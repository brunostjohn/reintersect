<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    FilePreviewFile,
    FilePreviewGallery,
  } from "#lib/components/ui/file-preview/types.js";
  import { m } from "@reintersect/copy/messages";
  import { formatFileSize } from "#lib/components/ui/file-preview/formatFileSize.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    file: FilePreviewFile;
    gallery?: FilePreviewGallery;
    live: boolean;
    actions?: Snippet;
    class?: string;
  }

  const { file, gallery, live, actions, class: className }: Props = $props();

  let imageWidth = $state(0);

  const interactive = $derived(live && gallery !== undefined);
  const aspectRatio = $derived(
    file.width && file.height ? `${file.width} / ${file.height}` : undefined,
  );

  const galleryAttachment = $derived(
    gallery && live
      ? gallery.attach(() => ({
          src: file.urls.inline,
          fileId: file.id,
          alt: file.fileName,
          width: file.width ?? 0,
          height: file.height ?? 0,
          blurhash: file.blurhash,
        }))
      : undefined,
  );
</script>

<div
  class={cn(
    "border-border/70 bg-muted/45 flex w-full max-w-md flex-col overflow-hidden rounded-xl border",
    className,
  )}
>
  <button
    type="button"
    class={cn(
      "bg-background/40 focus-visible:ring-ring block w-full overflow-hidden focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
      interactive && "cursor-zoom-in",
    )}
    aria-label={m.ui_file_preview_open_file({ fileName: file.fileName })}
    disabled={!interactive}
    {@attach galleryAttachment}
  >
    <img
      src={file.urls.thumbnail ?? file.urls.inline}
      srcset={file.urls.thumbnailSrcSet}
      sizes={file.urls.thumbnailSrcSet === undefined ? undefined : `${imageWidth || 448}px`}
      bind:clientWidth={imageWidth}
      alt={file.fileName}
      loading="lazy"
      decoding="async"
      class="block max-h-96 w-full object-contain"
      style:aspect-ratio={aspectRatio}
    >
  </button>

  <div class="border-border/70 flex items-center gap-2.5 border-t px-2.5 py-2">
    <span class="min-w-0 flex-1">
      <span class="block truncate text-[13px] font-medium" title={file.fileName}
        >{file.fileName}</span
      >
      <span class="text-muted-foreground block truncate text-[11px]">
        {formatFileSize(file.size)}
      </span>
    </span>
    {#if actions}
      <span class="flex shrink-0 items-center gap-1">{@render actions()}</span>
    {/if}
  </div>
</div>
