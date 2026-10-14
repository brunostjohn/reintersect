<script lang="ts">
  import MaybeStaticContent from "@reintersect/tiptap-svelte/components/MaybeStaticContent";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte/readOnlyConfigs";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import ViewerChatAlbum from "./ViewerChatAlbum.svelte";
  import { chatTrayDocument, chatTrayFiles } from "./viewerChatTray";
  import { useViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    messageId: string;
    fileIds: ReadonlyArray<string>;
    class?: string;
  }

  const { messageId, fileIds, class: className }: Props = $props();

  const viewer = useViewerContent();

  const tray = $derived(viewer === undefined ? null : chatTrayFiles(viewer.resources, fileIds));
  const rest = $derived(
    viewer === undefined || tray === null || tray.rest.length === 0
      ? null
      : {
          document: chatTrayDocument(tray.rest, viewer.resources),
          memoKey: `connect-view:tray:${messageId}:${Array.join(
            Array.map(tray.rest, ({ id }) => id),
            ",",
          )}`,
        },
  );
</script>

{#if tray !== null && (tray.photos.length > 0 || rest !== null)}
  <div
    class={cn("flex max-w-[28rem] flex-col gap-1.5", className)}
    data-testid="connect-viewer-chat-tray"
  >
    {#if tray.photos.length > 0}
      <ViewerChatAlbum photos={tray.photos} />
    {/if}
    {#if rest !== null}
      <MaybeStaticContent
        content={rest.document}
        memoKey={rest.memoKey}
        config={READ_ONLY_RICH_TEXT_CONFIG}
        type="comments"
        imageColumn={REPLY_IMAGE_COLUMN}
        class="text-sm"
      />
    {/if}
  </div>
{/if}
