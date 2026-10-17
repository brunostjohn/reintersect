<script lang="ts">
  import type { ReplyWithContent } from "$lib/components/circleChat/quotes/types";
  import type { AttachmentTrayItem } from "$lib/components/circleChat/types";
  import { cn } from "@reintersect/ui/utils";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";
  import MessageAttachmentPreview from "$lib/components/agents/messages/MessageAttachmentPreview.svelte";
  import ChatAlbum from "./ChatAlbum.svelte";
  import ChatDocumentCard from "./ChatDocumentCard.svelte";
  import ChatFileCard from "./ChatFileCard.svelte";
  import ChatTrayVideo from "./ChatTrayVideo.svelte";
  import { useTrayDownload } from "./trayDownload.svelte";
  import { directPreviewUrls } from "./trayLayout";
  import { splitTray } from "./traySplit";

  interface Props {
    items: ReadonlyArray<AttachmentTrayItem>;
    onreply?: ReplyWithContent;
    documents?: "card" | "wide";
    class?: string;
  }

  const { items, onreply, documents = "card", class: className }: Props = $props();

  const { download } = useTrayDownload();

  const tray = $derived(splitTray(items));
  const cardDocs = $derived(documents === "card" ? tray.docs : []);
  const wideDocs = $derived(documents === "wide" ? tray.docs : []);
</script>

{#if items.length > 0}
  <ImageGallery source="circle_chat">
    <div
      class={cn("@container/tray flex w-full max-w-md flex-col items-start gap-1.5", className)}
      data-chat-tray=""
    >
      {#if tray.images.length > 0}
        <ChatAlbum views={tray.images} />
      {/if}

      {#each tray.videos as view (view.fileUploadId)}
        <ChatTrayVideo {view} {onreply} />
      {/each}

      {#each wideDocs as doc (doc.view.fileUploadId)}
        <ChatDocumentCard view={doc.view} excerpt={doc.excerpt} layout="wide" class="max-w-none" />
      {/each}

      {#if cardDocs.length + tray.previews.length + tray.files.length > 0}
        <ul class="grid w-full grid-cols-2 gap-1.5 @[26rem]/tray:grid-cols-3" data-tray-files="">
          {#each cardDocs as doc (doc.view.fileUploadId)}
            <li class="min-w-0 [&>*]:w-full" data-tray-file="doc">
              <ChatDocumentCard view={doc.view} excerpt={doc.excerpt} />
            </li>
          {/each}

          {#each tray.previews as view (view.fileUploadId)}
            <li class="min-w-0 [&>*]:w-full" data-tray-file="preview">
              <MessageAttachmentPreview
                {view}
                variant="preview"
                ondownload={() => download(view.fileUploadId)}
                urlsOverride={directPreviewUrls(view)}
              />
            </li>
          {/each}

          {#each tray.files as view (view.fileUploadId)}
            <li class="min-w-0 [&>*]:w-full" data-tray-file="plain">
              <ChatFileCard {view} ondownload={() => download(view.fileUploadId)} />
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </ImageGallery>
{/if}
