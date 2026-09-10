<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FileIcon from "@lucide/svelte/icons/file";
  import { cn } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { ImageLightbox } from "$lib/components/agents/mdx/lightbox";
  import {
    ATTACHMENT_DOWNLOAD_FAILED,
    attachmentTypeLabel,
    formatAttachmentSize,
    isImageAttachmentView,
  } from "$lib/components/agents/model";
  import { AgentAttachmentClient, agentAttachmentContentUrl, eq } from "$lib/effect";
  import MessageAttachmentImage from "./MessageAttachmentImage.svelte";

  interface Props {
    views: readonly MessageAttachmentView[];
    align?: "start" | "end";
    class?: string;
    onsettled?: (fileUploadId: string) => void;
  }

  const { views, align = "end", class: className, onsettled }: Props = $props();

  let container = $state<HTMLDivElement>();
  let viewerOpen = $state(false);
  let viewerIndex = $state(0);
  let opener = $state<HTMLElement>();
  let keyboard = $state(false);

  const imageViews = $derived(views.filter(isImageAttachmentView));
  const lightboxImages = $derived(
    imageViews.map((view) => ({
      id: view.fileUploadId,
      url:
        view.previewUrl ??
        agentAttachmentContentUrl(view.fileUploadId, view.downloadable ? "final" : undefined),
      alt: view.fileName,
    })),
  );

  const downloadMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["downloadAgentAttachment"],
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* AgentAttachmentClient;

        return yield* client.download(id);
      }),
    }),
  );

  const download = async (id: string) => {
    const file = await downloadMutation.mutateAsync(id).catch(() => undefined);

    if (file === undefined) {
      toast.error(ATTACHMENT_DOWNLOAD_FAILED);
      return;
    }

    const anchor = document.createElement("a");

    anchor.href = file.url;
    anchor.download = file.fileName;
    anchor.rel = "noopener";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  };

  const requestDownload = (view: MessageAttachmentView) => {
    if (!view.downloadable) return;

    void download(view.fileUploadId);
  };

  const openViewer = (
    fileUploadId: string,
    event: MouseEvent & { currentTarget: HTMLButtonElement },
  ) => {
    opener = event.currentTarget;
    keyboard = event.detail === 0;
    viewerIndex = imageViews.findIndex((view) => view.fileUploadId === fileUploadId);
    viewerOpen = true;
  };
</script>

<div
  bind:this={container}
  class={cn(
    "flex flex-wrap items-start gap-2",
    align === "end" ? "justify-end" : "justify-start",
    className,
  )}
>
  {#each views as view (view.fileUploadId)}
    {#if isImageAttachmentView(view)}
      <MessageAttachmentImage
        {view}
        {onsettled}
        onopen={(event) => openViewer(view.fileUploadId, event)}
        ondownload={() => void download(view.fileUploadId)}
      />
    {:else}
      <button
        type="button"
        title={view.fileName}
        aria-label={`Download ${view.fileName}`}
        aria-disabled={!view.downloadable}
        class={cn(
          "border-border/70 bg-muted/45 hover:bg-muted/60 group/attachment relative flex h-16 w-40 items-center gap-2.5 rounded-xl border px-2.5 text-left transition-colors",
          !view.downloadable && "opacity-60",
        )}
        onclick={() => requestDownload(view)}
      >
        <span class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-lg">
          <FileIcon class="text-muted-foreground size-4" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-[13px] font-medium">{view.fileName}</span>
          <span class="text-muted-foreground block text-[11px]">
            {`${attachmentTypeLabel(view.fileName, view.mimeType)} · ${formatAttachmentSize(view.fileSize)}`}
          </span>
        </span>
        <span
          aria-hidden="true"
          class="bg-primary text-primary-foreground absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full opacity-0 shadow-sm transition-opacity group-focus-visible/attachment:opacity-100 group-hover/attachment:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <DownloadIcon class="size-3" />
        </span>
      </button>
    {/if}
  {/each}
</div>

{#if lightboxImages.length > 0}
  <ImageLightbox
    images={lightboxImages}
    {container}
    bind:open={viewerOpen}
    bind:index={viewerIndex}
    {opener}
    {keyboard}
  />
{/if}
