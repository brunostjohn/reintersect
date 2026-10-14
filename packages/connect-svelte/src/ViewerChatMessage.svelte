<script lang="ts">
  import type { ViewerChatConversationView, ViewerChatMessageView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { cn } from "@reintersect/ui/utils";
  import { useConnectHydration } from "./connectHydration.svelte";
  import ViewerChatAvatar from "./ViewerChatAvatar.svelte";
  import ViewerChatCard from "./ViewerChatCard.svelte";
  import ViewerChatHeader from "./ViewerChatHeader.svelte";
  import ViewerChatReplyLine from "./ViewerChatReplyLine.svelte";
  import ViewerChatTime from "./ViewerChatTime.svelte";
  import ViewerChatTray from "./ViewerChatTray.svelte";
  import ViewerContent from "./ViewerContent.svelte";
  import ViewerReactions from "./ViewerReactions.svelte";
  import { chatConversationTitle, hasChatBody } from "./viewerChat";

  interface Props {
    message: ViewerChatMessageView;
    grouped?: boolean;
    conversation?: ViewerChatConversationView | null;
  }

  const { message, grouped = false, conversation = null }: Props = $props();

  const TOPIC_CLASS = "min-w-0 truncate text-xs leading-5 text-muted-foreground";

  const hydration = useConnectHydration();

  const machine = $derived(message.author.kind === "agent");
  const topic = $derived(
    conversation === null
      ? null
      : { title: chatConversationTitle(conversation.title), href: conversation.href },
  );
</script>

<div
  class={cn(
    "group/chat-row rounded-lg px-2 pb-0.5 transition-colors [@media(hover:hover)]:hover:bg-muted/30",
    grouped ? "pt-0.5" : "pt-2",
  )}
  data-message-id={message.id}
  data-permalink-wash=""
  data-testid="connect-viewer-chat-row"
>
  {#if message.replyTo !== null}
    <ViewerChatReplyLine target={message.replyTo} />
  {/if}

  <div class="flex gap-3">
    <div class="relative w-8 shrink-0">
      {#if !grouped}
        <ViewerChatAvatar author={message.author} sizes="32px" class="size-8" />
      {:else if hydration.current}
        <ViewerChatTime
          time={message.createdAt}
          href={message.href}
          class="absolute left-1/2 top-0 flex h-[1.3125rem] -translate-x-1/2 items-center text-[0.65rem] leading-none opacity-0 group-focus-within/chat-row:opacity-100 [@media(hover:hover)]:group-hover/chat-row:opacity-100"
        />
      {/if}
    </div>

    <div class="min-w-0 flex-1">
      {#if !grouped}
        <ViewerChatHeader author={message.author} time={message.createdAt} href={message.href}>
          {#if topic !== null}
            <span
              class="flex min-w-0 grow basis-32 items-center gap-1.5"
              data-testid="connect-viewer-chat-topic"
            >
              <span aria-hidden="true" class="shrink-0 text-xs text-muted-foreground/60">·</span>
              {#if topic.href === null}
                <span class={TOPIC_CLASS}>{topic.title}</span>
              {:else}
                <a
                  href={topic.href}
                  class={cn(
                    TOPIC_CLASS,
                    "rounded-sm transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  )}
                  aria-label={m.connect_viewer_chat_conversation_open({ title: topic.title })}
                >
                  {topic.title}
                </a>
              {/if}
            </span>
          {/if}
        </ViewerChatHeader>
      {/if}

      {#if hasChatBody(message.content)}
        <div class={cn("min-w-0 break-words", message.gif && "max-w-80")}>
          <ViewerContent
            itemId={message.id}
            content={message.content}
            fileIds={message.fileIds}
            memoKey={`connect-view:chat:${message.id}:${message.editedAt ?? message.createdAt}`}
            type="comments"
            imageColumn={REPLY_IMAGE_COLUMN}
            class={cn("text-sm leading-[1.5]", machine && "text-muted-foreground")}
          />
        </div>
      {/if}

      {#each message.cards as card, index (index)}
        <ViewerChatCard {card} class="mt-1.5" />
      {/each}

      {#if message.fileIds.length > 0}
        <ViewerChatTray messageId={message.id} fileIds={message.fileIds} class="mt-1.5" />
      {/if}

      <ViewerReactions reactions={message.reactions} class="mt-1" />

      {#if message.editedAt !== null}
        <p class="mt-0.5 text-xs leading-4 text-muted-foreground">{m.connect_viewer_edited()}</p>
      {/if}
    </div>
  </div>
</div>
