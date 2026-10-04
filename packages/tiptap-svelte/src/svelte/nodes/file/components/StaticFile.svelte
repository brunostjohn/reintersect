<script lang="ts">
  import type {
    CodeFilePreviewBlock,
    FilePreviewSource,
    FilePreviewUrls,
  } from "@reintersect/ui/file-preview";
  import type { Component } from "svelte";
  import Download from "@lucide/svelte/icons/download";
  import Link2 from "@lucide/svelte/icons/link-2";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import { FilePreview, storedTextPreview } from "@reintersect/ui/file-preview";
  import InteractiveCodeBlock from "#svelte/nodes/codeBlock/InteractiveCodeBlock.svelte";
  import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";

  interface Props {
    id?: string | null;
    title?: string | null;
    size?: number | null;
    type?: string | null;
    file?: string | null;
    urls?: FilePreviewUrls;
    pages?: number | null;
    preview?: string | null;
    source?: FilePreviewSource;
  }

  const {
    id,
    title = m.editor_file_default_title(),
    size = 0,
    type,
    file,
    urls,
    pages,
    preview,
    source = "read_only",
  }: Props = $props();

  const downloads = useMediaAdapter()?.downloads;
</script>

{#snippet inertAction(Icon: Component<{ class?: string }>)}
  <Button
    variant="ghost"
    tabindex={-1}
    aria-hidden="true"
    class="flex h-7 w-7 flex-row rounded-none bg-transparent p-0 text-muted-foreground"
  >
    <Icon class="size-4" />
  </Button>
{/snippet}

<div class="relative w-full py-2 leading-none">
  <file
    hidden
    data-id={id}
    data-title={title}
    data-size={size}
    data-type={type}
    data-file={file}
    data-pages={pages}
    data-preview={preview}
  ></file>
  <div contenteditable="false" data-rei-copy-ignore class="group/node-file w-full rounded-lg">
    <FilePreview
      id={id ?? ""}
      fileName={title ?? m.editor_file_default_title()}
      mimeType={type ?? ""}
      size={size ?? 0}
      pageCount={pages}
      textPreview={storedTextPreview(preview, size ?? 0)}
      urls={urls ?? { inline: "", content: "direct" }}
      {source}
      live={false}
      available={urls !== undefined}
    >
      {#snippet actions()}
        {#if file || downloads}
          {@render inertAction(Download)}
        {/if}
        {#if id && downloads?.copyLink}
          {@render inertAction(Link2)}
        {/if}
      {/snippet}
      {#snippet code(block: CodeFilePreviewBlock)}
        <InteractiveCodeBlock
          language={block.language}
          content={block.content}
          file={{ name: block.fileName, size: block.sizeLabel }}
          actions={block.actions}
        />
      {/snippet}
    </FilePreview>
  </div>
</div>
