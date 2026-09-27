<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FileIcon from "@lucide/svelte/icons/file";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";
  import {
    ATTACHMENT_DOWNLOAD_FAILED,
    attachmentTypeLabel,
    formatAttachmentSize,
    isImageAttachmentView,
  } from "$lib/components/agents/model";
  import { isVideoAttachmentView } from "$lib/components/agents/model/messageAttachmentViews";
  import { AgentAttachmentClient, eq } from "$lib/effect";
  import MessageAttachmentImage from "./MessageAttachmentImage.svelte";
  import MessageAttachmentVideo from "./MessageAttachmentVideo.svelte";

  interface Props {
    views: readonly MessageAttachmentView[];
    align?: "start" | "end";
    class?: string;
    onsettled?: (fileUploadId: string) => void;
  }

  interface DownloadRequest {
    id: string;
    variant?: "jpeg";
  }

  const { views, align = "end", class: className, onsettled }: Props = $props();

  const videos = $derived(views.filter(isVideoAttachmentView));
  const tiles = $derived(views.filter((view) => !isVideoAttachmentView(view)));

  const downloadMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["downloadAgentAttachment"],
      mutationFn: Effect.fnUntraced(function* ({ id, variant }: DownloadRequest) {
        const client = yield* AgentAttachmentClient;

        return yield* client.download(id, variant);
      }),
    }),
  );

  const download = async (request: DownloadRequest) => {
    const file = await downloadMutation.mutateAsync(request).catch(() => undefined);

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

    void download({ id: view.fileUploadId });
  };
</script>

<ImageGallery>
  <div
    class={cn(
    "flex flex-col gap-2",
    align === "end" ? "items-end" : "items-start",
    videos.length > 0 && "w-full",
    className,
  )}
  >
    {#each videos as view (view.fileUploadId)}
      <MessageAttachmentVideo {view} />
    {/each}

    {#if tiles.length > 0}
      <div
        class={cn(
        "flex w-full flex-wrap items-start gap-2",
        align === "end" ? "justify-end" : "justify-start",
      )}
      >
        {#each tiles as view (view.fileUploadId)}
          {#if isImageAttachmentView(view)}
            <MessageAttachmentImage
              {view}
              {onsettled}
              ondownload={() => void download({ id: view.fileUploadId, variant: "jpeg" })}
            />
          {:else}
            <button
              type="button"
              title={view.fileName}
              aria-label={m.common_actions_download_file({ fileName: view.fileName })}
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
    {/if}
  </div>
</ImageGallery>
