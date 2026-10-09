<script lang="ts">
  import DownloadIcon from "@lucide/svelte/icons/download";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { stringAttr } from "@reintersect/agent-markdown-svelte";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { FileTypeIcon, FileTypeTag } from "@reintersect/ui/file-type-icon";
  import { getAttachmentContext } from "$lib/components/agents/mdx/attachmentContext";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";
  import MessageAttachmentPreview from "$lib/components/agents/messages/MessageAttachmentPreview.svelte";
  import MessageAttachments from "$lib/components/agents/messages/MessageAttachments.svelte";
  import { useAttachmentDownload } from "$lib/components/agents/messages/useAttachmentDownload.svelte";
  import { isImageAttachmentView, messageAttachmentViews } from "$lib/components/agents/model";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props }: Props = $props();

  const attachments = getAttachmentContext();
  const downloader = useAttachmentDownload();

  const attachmentId = $derived(stringAttr(props.attachmentId));
  const label = $derived(stringAttr(props.label) ?? m.common_labels_file());
  const view = $derived(
    messageAttachmentViews({
      attachments: (attachments?.() ?? []).filter(
        ({ fileUpload }) => fileUpload?.id === attachmentId,
      ),
      pending: [],
    })[0],
  );

  const download = async () => {
    if (attachmentId === undefined || downloader.pending) return;

    await downloader.download({ id: attachmentId });
  };
</script>

{#if view !== undefined && isImageAttachmentView(view)}
  <MessageAttachments views={[view]} align="start" class="my-3" />
{:else if view !== undefined}
  <div class="not-prose my-3 w-full">
    <ImageGallery>
      {#snippet children()}
        <MessageAttachmentPreview {view} ondownload={() => void download()} />
      {/snippet}
    </ImageGallery>
  </div>
{:else if attachmentId !== undefined}
  <div
    class="not-prose border-border/70 bg-muted/30 my-3 flex w-fit max-w-full items-center gap-3 rounded-xl border p-3"
  >
    <div class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-xl">
      <FileTypeIcon fileName={label} size={20} />
    </div>
    <div class="flex min-w-0 max-w-64 flex-1 flex-col gap-0.5">
      <span class="flex min-w-0 items-center">
        <span class="truncate text-sm leading-5 font-medium" title={label}>{label}</span>
        <FileTypeTag fileName={label} class="ml-1.5" />
      </span>
    </div>
    <Button
      size="icon"
      variant="secondary"
      class="ml-1 size-9 shrink-0 rounded-full"
      aria-label={m.common_actions_download_file({ fileName: label })}
      onclick={() => void download()}
      disabled={downloader.pending}
    >
      {#if downloader.pending}
        <LoaderCircleIcon class="size-4 animate-spin" />
      {:else}
        <DownloadIcon class="size-4" />
      {/if}
    </Button>
  </div>
{/if}
