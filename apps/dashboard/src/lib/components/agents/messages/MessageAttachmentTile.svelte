<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import {
    DocumentDialog,
    documentFormat,
    filePreviewKind,
    formatFileSize,
    presentationFormat,
  } from "@reintersect/ui/file-preview";
  import { FileTypeIcon, FileTypeTag } from "@reintersect/ui/file-type-icon";
  import MessageAttachmentPreview from "./MessageAttachmentPreview.svelte";

  interface Props {
    view: MessageAttachmentView;
    ondownload: () => void;
  }

  const { view, ondownload }: Props = $props();

  const kind = $derived(filePreviewKind({ fileName: view.fileName, mimeType: view.mimeType }));
  const cardTile = $derived.by(() => {
    if (!view.downloadable) return false;
    if (kind === "pdf" || kind === "iwork" || kind === "spreadsheet") return true;
    if (kind === "document") return documentFormat(view) !== "unsupported";

    return kind === "presentation" && presentationFormat(view) === "pptx";
  });
  const meta = $derived(
    [
      formatFileSize(view.fileSize),
      view.pageCount === undefined
        ? undefined
        : m.ui_file_preview_page_count({ count: view.pageCount }),
    ]
      .filter(Boolean)
      .join(" · "),
  );

  let open = $state(false);
</script>

{#snippet download()}
  <Button
    variant="ghost"
    size="icon"
    class="text-muted-foreground hover:text-foreground relative size-8"
    aria-label={m.common_actions_download_file({ fileName: view.fileName })}
    title={m.common_actions_download_file({ fileName: view.fileName })}
    disabled={!view.downloadable}
    onclick={ondownload}
  >
    <DownloadIcon class="size-4" aria-hidden="true" />
  </Button>
{/snippet}

{#if cardTile}
  <MessageAttachmentPreview {view} {ondownload} variant="tile" />
{:else}
  <div
    class="group/file-tile border-border/70 bg-muted/45 hover:bg-muted/70 relative flex h-16 w-56 max-w-full items-center gap-2.5 overflow-hidden rounded-xl border px-3 transition-colors"
  >
    {#if view.downloadable}
      <button
        type="button"
        class="focus-visible:ring-ring absolute inset-0 cursor-pointer rounded-xl focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
        aria-label={m.ui_file_preview_open_file({ fileName: view.fileName })}
        onclick={() => (open = true)}
      ></button>
    {/if}

    <span
      class="bg-background/70 pointer-events-none grid size-9 shrink-0 place-items-center rounded-lg"
    >
      <FileTypeIcon fileName={view.fileName} mimeType={view.mimeType} size={16} />
    </span>

    <span class="pointer-events-none flex min-w-0 flex-1 flex-col gap-px">
      <span class="flex min-w-0 items-center">
        <span class="truncate text-[13px] leading-[18px] font-medium" title={view.fileName}
          >{view.fileName}</span
        >
        <FileTypeTag fileName={view.fileName} mimeType={view.mimeType} class="ml-1.5" />
      </span>
      <span class="text-muted-foreground truncate text-[11px] leading-4">{meta}</span>
    </span>

    <span class="relative flex shrink-0 items-center"> {@render download()} </span>
  </div>

  {#if view.downloadable}
    <DocumentDialog
      {open}
      fileName={view.fileName}
      actions={download}
      onclose={() => (open = false)}
    >
      <div class="p-4">
        <MessageAttachmentPreview {view} {ondownload} />
      </div>
    </DocumentDialog>
  {/if}
{/if}
