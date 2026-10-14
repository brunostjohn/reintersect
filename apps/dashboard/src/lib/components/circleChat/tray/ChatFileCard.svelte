<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { DocumentDialog, FileCard, formatFileSize } from "@reintersect/ui/file-preview";
  import MessageAttachmentPreview from "$lib/components/agents/messages/MessageAttachmentPreview.svelte";

  interface Props {
    view: MessageAttachmentView;
    ondownload: () => void;
  }

  const { view, ondownload }: Props = $props();

  let open = $state(false);
</script>

{#snippet download()}
  <Button
    variant="ghost"
    size="icon"
    class="size-8 text-muted-foreground hover:text-foreground"
    aria-label={m.common_actions_download_file({ fileName: view.fileName })}
    title={m.common_actions_download_file({ fileName: view.fileName })}
    disabled={!view.downloadable}
    onclick={ondownload}
  >
    <DownloadIcon class="size-4" aria-hidden="true" />
  </Button>
{/snippet}

<FileCard
  fileName={view.fileName}
  mimeType={view.mimeType}
  meta={formatFileSize(view.fileSize)}
  label={m.ui_file_preview_open_file({ fileName: view.fileName })}
  actions={view.downloadable ? download : undefined}
  disabled={!view.downloadable}
  onopen={() => (open = true)}
/>

{#if view.downloadable}
  <DocumentDialog {open} fileName={view.fileName} actions={download} onclose={() => (open = false)}>
    <div class="p-4">
      <MessageAttachmentPreview {view} {ondownload} />
    </div>
  </DocumentDialog>
{/if}
