<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { cn } from "@reintersect/ui/utils";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";
  import { isImageAttachmentView } from "$lib/components/agents/model";
  import { isVideoAttachmentView } from "$lib/components/agents/model/messageAttachmentViews";
  import MessageAttachmentImage from "./MessageAttachmentImage.svelte";
  import MessageAttachmentTile from "./MessageAttachmentTile.svelte";
  import MessageAttachmentVideo from "./MessageAttachmentVideo.svelte";
  import { useAttachmentDownload } from "./useAttachmentDownload.svelte";

  interface Props {
    views: readonly MessageAttachmentView[];
    align?: "start" | "end";
    class?: string;
    onsettled?: (fileUploadId: string) => void;
  }

  const { views, align = "end", class: className, onsettled }: Props = $props();

  const { download } = useAttachmentDownload();

  const hasVideo = $derived(views.some(isVideoAttachmentView));

  const downloadFile = (view: MessageAttachmentView) => {
    if (!view.downloadable) return;

    void download({ id: view.fileUploadId });
  };
</script>

<ImageGallery>
  <div
    class={cn(
      "flex flex-wrap items-start gap-2",
      align === "end" ? "justify-end" : "justify-start",
      hasVideo && "w-full",
      className,
    )}
  >
    {#each views as view (view.fileUploadId)}
      {#if isVideoAttachmentView(view)}
        <MessageAttachmentVideo {view} />
      {:else if isImageAttachmentView(view)}
        <MessageAttachmentImage
          {view}
          {onsettled}
          ondownload={() => void download({ id: view.fileUploadId, variant: "jpeg" })}
        />
      {:else}
        <MessageAttachmentTile {view} ondownload={() => downloadFile(view)} />
      {/if}
    {/each}
  </div>
</ImageGallery>
