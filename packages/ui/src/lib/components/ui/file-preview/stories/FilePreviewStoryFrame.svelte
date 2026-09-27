<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    CodeFilePreviewBlock,
    FilePreviewGallery,
  } from "#lib/components/ui/file-preview/types.js";
  import { setFilePreviewAnalytics } from "#lib/components/ui/file-preview/analytics.js";
  import {
    GalleryOpenOriginal,
    GalleryViewer,
    ImageGallery,
  } from "#lib/components/ui/image-gallery/index.js";

  interface Props {
    children: Snippet<[{ gallery: FilePreviewGallery; code: Snippet<[CodeFilePreviewBlock]> }]>;
  }

  const { children }: Props = $props();

  const gallery = new ImageGallery("read_only");

  const openUrlFor = (key: string) =>
    gallery.images.find((image) => image.key === key)?.document?.openUrl;

  setFilePreviewAnalytics(() => undefined);
</script>

{#snippet code(block: CodeFilePreviewBlock)}
  <div class="relative">
    <div
      class="bg-background border-border/70 absolute right-3 top-3 flex max-w-[calc(100%-1.5rem)] items-center gap-0.5 rounded-xl border px-1 shadow-lg"
    >
      <span class="flex min-w-0 items-center gap-1 whitespace-nowrap px-2 text-xs">
        <span class="truncate font-medium" title={block.fileName}>{block.fileName}</span>
        <span class="text-muted-foreground shrink-0">· {block.sizeLabel}</span>
      </span>
      {#if block.actions}
        <span class="flex shrink-0 items-center gap-0.5">{@render block.actions()}</span>
      {/if}
    </div>
    <pre
      class="border-border/70 bg-muted/45 max-h-[30rem] overflow-auto rounded-xl border p-3 pt-14 text-xs"
      data-language={block.language}
    >{block.content}</pre>
  </div>
{/snippet}

<div class="w-[36rem] max-w-full">{@render children({ gallery, code })}</div>

{#if gallery.request}
  <GalleryViewer images={gallery.images} request={gallery.request} onclose={() => gallery.close()}>
    {#snippet actions(key)}
      {@const openUrl = openUrlFor(key)}
      {#if openUrl}
        <GalleryOpenOriginal href={openUrl} />
      {/if}
    {/snippet}
  </GalleryViewer>
{/if}
