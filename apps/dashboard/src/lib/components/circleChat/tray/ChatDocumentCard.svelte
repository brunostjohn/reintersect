<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FileText from "@lucide/svelte/icons/file-text";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { DocumentDialog, FileCard, formatFileSize } from "@reintersect/ui/file-preview";
  import MessageAttachmentPreview from "$lib/components/agents/messages/MessageAttachmentPreview.svelte";
  import { useTrayDownload } from "./trayDownload.svelte";
  import { docExcerpt, readingMinutes } from "./trayLayout";

  interface Props {
    view: MessageAttachmentView;
    excerpt: string | null;
    layout?: "card" | "wide";
    class?: string;
  }

  const { view, excerpt, layout = "card", class: className }: Props = $props();

  const { download } = useTrayDownload();

  const title = $derived(view.fileName.trim() || m.circle_chat_stream_document_untitled());
  const minutes = $derived(readingMinutes(view.fileSize));
  const readTime = $derived(m.circle_chat_stream_document_read_time({ count: minutes }));
  const preview = $derived.by(() => {
    if (excerpt === null) return null;

    const lines = docExcerpt(excerpt);

    return lines.truncated
      ? m.circle_chat_stream_document_excerpt_truncated({ excerpt: lines.text })
      : lines.text;
  });

  let open = $state(false);

  const save = () => {
    if (view.downloadable) download(view.fileUploadId);
  };
</script>

{#snippet downloadAction()}
  <Button
    variant="ghost"
    size="icon"
    class="size-8 text-muted-foreground hover:text-foreground"
    aria-label={m.common_actions_download_file({ fileName: view.fileName })}
    title={m.common_actions_download_file({ fileName: view.fileName })}
    disabled={!view.downloadable}
    onclick={save}
  >
    <DownloadIcon class="size-4" aria-hidden="true" />
  </Button>
{/snippet}

{#snippet excerptPreview()}
  <span class="block overflow-hidden bg-background p-2">
    <span class="line-clamp-4 text-[11px] leading-[15px] text-pretty text-foreground/80">
      {preview}
    </span>
  </span>
{/snippet}

{#if layout === "card"}
  <FileCard
    fileName={title}
    mimeType={view.mimeType}
    meta={formatFileSize(view.fileSize)}
    label={m.circle_chat_stream_document_open({ fileName: title })}
    preview={preview === null ? undefined : excerptPreview}
    actions={view.downloadable ? downloadAction : undefined}
    disabled={!view.downloadable}
    onopen={() => (open = true)}
    class={className}
  />
{:else}
  <button
    type="button"
    class={cn(
      "group/doc flex w-full max-w-sm flex-col gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
      className,
    )}
    aria-label={m.circle_chat_stream_document_open({ fileName: title })}
    disabled={!view.downloadable}
    data-doc-card="wide"
    onclick={() => (open = true)}
  >
    {#if preview}
      <span class="line-clamp-4 text-pretty text-[13px] leading-5 text-foreground/85">
        {preview}
      </span>
    {/if}

    <span class="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
      <FileText class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="min-w-0 truncate font-medium text-foreground/80">{title}</span>
      <span aria-hidden="true">·</span>
      <span class="shrink-0 tabular-nums">{readTime}</span>
    </span>
  </button>
{/if}

{#if view.downloadable}
  <DocumentDialog {open} fileName={title} actions={downloadAction} onclose={() => (open = false)}>
    <div class="p-4">
      <MessageAttachmentPreview {view} ondownload={save} />
    </div>
  </DocumentDialog>
{/if}
