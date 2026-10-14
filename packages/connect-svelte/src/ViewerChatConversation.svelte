<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { VideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
  import type { Snippet } from "svelte";
  import type {
    ViewChatPage,
    ViewConversation,
    ViewerPagesQuery,
    ViewerQueryFailure,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { useConnectHydration } from "./connectHydration.svelte";
  import ViewerChatAvatar from "./ViewerChatAvatar.svelte";
  import ViewerChatList from "./ViewerChatList.svelte";
  import ViewerComposerSlot from "./ViewerComposerSlot.svelte";
  import ViewerConversationSkeleton from "./ViewerConversationSkeleton.svelte";
  import ViewerDecision from "./ViewerDecision.svelte";
  import ViewerError from "./ViewerError.svelte";
  import { chatConversationTitle, chatEndReached } from "./viewerChat";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { scrollPageToTop } from "./viewerScroller";
  import { viewerDay } from "./viewerTime";
  import { seekViewerVideoMoment } from "./viewerVideoMoment.svelte";

  interface Props {
    conversation: ViewConversation | undefined;
    failure: ViewerQueryFailure | null;
    chat: ViewerPagesQuery<ViewChatPage>;
    chatProvider: ConnectChatProvider | null;
    archived: boolean;
    whereStands?: string | null;
    status?: Snippet;
    videoMoment?: VideoMomentSearch | null;
    onVideoMomentSeek?: () => void;
    onRetry: () => void;
  }

  const {
    conversation,
    failure,
    chat,
    chatProvider,
    archived,
    whereStands = null,
    status,
    videoMoment = null,
    onVideoMomentSeek,
    onRetry,
  }: Props = $props();

  const hydration = useConnectHydration();
  const viewer = useViewerContent();

  const slotVisible = $derived(
    !archived && chat.data !== undefined && chatEndReached(chat.data.pages),
  );

  seekViewerVideoMoment({ moment: () => videoMoment, onSeek: () => onVideoMomentSeek });
</script>

{#snippet body(conversation: ViewConversation)}
  <header class="flex flex-col gap-2">
    <div class="flex min-w-0 items-start gap-3">
      <h1 class="min-w-0 flex-1 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
        {chatConversationTitle(conversation.title)}
      </h1>
      {#if status}
        <div class="shrink-0 pt-1.5" data-testid="connect-viewer-chat-conversation-status">
          {@render status()}
        </div>
      {/if}
    </div>
    {#if whereStands !== null}
      <p
        class="text-pretty text-[15px] leading-6 text-muted-foreground"
        data-testid="connect-viewer-chat-conversation-stands"
      >
        {whereStands}
      </p>
    {/if}
    <p class="flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
      <ViewerChatAvatar author={conversation.author} sizes="16px" class="size-4 shrink-0" />
      <span class="min-w-0 truncate">
        {m.connect_viewer_chat_started_by({ name: conversation.author.name })}
      </span>
      <span aria-hidden="true">·</span>
      <time class="shrink-0" datetime={conversation.createdAt}>
        {viewerDay(conversation.createdAt, hydration.current)}
      </time>
    </p>
  </header>

  {#if conversation.decision !== null}
    <div class="pt-5">
      <ViewerDecision decision={conversation.decision} />
    </div>
  {/if}

  <div class="flex flex-col gap-3 pt-4">
    <ViewerChatList {chat} entry="start" topics={false} class="-mx-2" />

    {#if slotVisible}
      <ViewerComposerSlot provider={chatProvider} surface="chat" />
    {/if}
  </div>
{/snippet}

<article
  class="flex flex-col"
  data-testid="connect-viewer-chat-conversation"
  {@attach scrollPageToTop}
>
  {#if conversation}
    <svelte:boundary onerror={(error) => viewer?.reportError(error)}>
      {@render body(conversation)}

      {#snippet failed(_: unknown, reset: () => void)}
        <ViewerError
          line={m.connect_viewer_conversation_render_failed()}
          onRetry={() => {
            reset();
            onRetry();
          }}
        />
      {/snippet}
    </svelte:boundary>
  {:else if failure === "missing"}
    <p class="py-10 text-center text-sm text-muted-foreground">
      {m.connect_viewer_conversation_missing()}
    </p>
  {:else if failure !== null}
    <ViewerError line={m.connect_viewer_conversation_load_failed()} {onRetry} />
  {:else}
    <ViewerConversationSkeleton />
  {/if}
</article>
