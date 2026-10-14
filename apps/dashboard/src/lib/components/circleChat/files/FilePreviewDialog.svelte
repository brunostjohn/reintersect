<script lang="ts">
  import type { FileItem } from "./filesModel";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { DocumentDialog } from "@reintersect/ui/file-preview";
  import MessageAttachmentPreview from "$lib/components/agents/messages/MessageAttachmentPreview.svelte";

  interface Props {
    item: FileItem | null;
    open: boolean;
    onclose: () => void;
    ondownload: (fileUploadId: string) => void;
  }

  const { item, open, onclose, ondownload }: Props = $props();
</script>

{#if item !== null}
  {@const view = item.view}

  {#snippet downloadAction()}
    <Button
      variant="ghost"
      size="icon"
      class="size-11 text-muted-foreground hover:text-foreground"
      aria-label={m.common_actions_download_file({ fileName: view.fileName })}
      title={m.common_actions_download_file({ fileName: view.fileName })}
      disabled={!view.downloadable}
      onclick={() => ondownload(view.fileUploadId)}
    >
      <DownloadIcon class="size-5" aria-hidden="true" />
    </Button>
  {/snippet}

  <DocumentDialog {open} fileName={view.fileName} actions={downloadAction} {onclose}>
    <div class="p-4">
      <MessageAttachmentPreview
        {view}
        source="circle_chat"
        ondownload={() => ondownload(view.fileUploadId)}
      />
    </div>
  </DocumentDialog>
{/if}
