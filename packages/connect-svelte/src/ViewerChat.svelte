<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { VideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
  import type { Attachment } from "svelte/attachments";
  import type { ViewChatPage, ViewerAnchor, ViewerPagesQuery } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { on } from "svelte/events";
  import ViewerChatList from "./ViewerChatList.svelte";
  import ViewerComposerSlot from "./ViewerComposerSlot.svelte";
  import { chatTargetMissing } from "./viewerChat";
  import { VIEWER_CHAT_STREAM_CLASS, VIEWER_COLUMN_CLASS } from "./viewerChatLayout";
  import { seekViewerVideoMoment } from "./viewerVideoMoment.svelte";

  interface Props {
    chat: ViewerPagesQuery<ViewChatPage>;
    target?: string | null;
    restore?: ViewerAnchor | null;
    chatProvider: ConnectChatProvider | null;
    archived: boolean;
    videoMoment?: VideoMomentSearch | null;
    onVideoMomentSeek?: () => void;
    onAnchor?: (anchor: ViewerAnchor) => void;
  }

  const {
    chat,
    target = null,
    restore = null,
    chatProvider,
    archived,
    videoMoment = null,
    onVideoMomentSeek,
    onAnchor,
  }: Props = $props();

  const missing = $derived(chat.data !== undefined && chatTargetMissing(chat.data.pages, target));

  let scrolled = $state(false);

  const trackScrolled: Attachment<HTMLElement> = (scroller) => {
    const sync = () => {
      scrolled = scroller.scrollTop > 0;
    };

    sync();
    return on(scroller, "scroll", sync, { passive: true });
  };

  seekViewerVideoMoment({ moment: () => videoMoment, onSeek: () => onVideoMomentSeek });
</script>

<section
  class="flex min-h-0 flex-1 flex-col"
  aria-label={m.connect_viewer_tab_chat()}
  data-testid="connect-viewer-chat"
>
  {#if missing}
    <p
      class={cn(VIEWER_COLUMN_CLASS, "shrink-0 pt-3 text-sm text-muted-foreground")}
      data-testid="connect-viewer-chat-message-missing"
    >
      {m.connect_viewer_chat_message_missing()}
    </p>
  {/if}

  <div class="relative flex min-h-0 flex-1 flex-col">
    <div
      class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-gutter:stable_both-edges]"
      style:overflow-y="auto"
      data-testid="connect-viewer-chat-scroller"
      {@attach trackScrolled}
    >
      <div class={cn(VIEWER_CHAT_STREAM_CLASS, "flex min-h-full flex-col justify-end pb-2")}>
        <ViewerChatList {chat} {target} {restore} entry="end" {onAnchor} />
      </div>
    </div>

    <div
      class="pointer-events-none absolute inset-x-0 top-0 z-[2] mx-auto h-6 max-w-3xl bg-gradient-to-b from-background to-transparent opacity-0 transition-opacity duration-200 ease-out data-[scrolled]:opacity-100"
      aria-hidden="true"
      data-scrolled={scrolled ? "" : undefined}
      data-testid="connect-viewer-chat-fade"
    ></div>
  </div>

  {#if !archived}
    <div class={cn(VIEWER_COLUMN_CLASS, "shrink-0 pb-4 pt-2")}>
      <ViewerComposerSlot provider={chatProvider} surface="chat" />
    </div>
  {/if}
</section>
