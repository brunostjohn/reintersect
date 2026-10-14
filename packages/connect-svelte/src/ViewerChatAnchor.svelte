<script lang="ts">
  import type { ViewChatAnchor } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { useConnectHydration } from "./connectHydration.svelte";
  import ViewerChatAvatar from "./ViewerChatAvatar.svelte";
  import ViewerChatHeader from "./ViewerChatHeader.svelte";
  import { chatConversationTitle, chatConversationView } from "./viewerChat";
  import { chatActivityLabel } from "./viewerChatTime";

  interface Props {
    row: ViewChatAnchor;
  }

  const { row }: Props = $props();

  const TITLE_CLASS = "min-w-0 truncate text-sm font-semibold leading-5";

  const hydration = useConnectHydration();

  const conversation = $derived(chatConversationView(row.conversation));
  const title = $derived(chatConversationTitle(conversation.title));
  const activity = $derived(
    row.replyCount === 0
      ? m.connect_viewer_chat_anchor_no_replies()
      : m.connect_viewer_chat_anchor_activity({
          replies: m.connect_viewer_reply_count({ count: row.replyCount }),
          time: chatActivityLabel({
            at: row.lastActivityAt,
            now: hydration.current ? Date.now() : null,
          }),
        }),
  );
</script>

<div
  class="px-2 pb-0.5 pt-3"
  data-conversation-id={conversation.id}
  data-testid="connect-viewer-chat-anchor"
>
  <div class="flex gap-3">
    <div class="w-8 shrink-0">
      <ViewerChatAvatar author={row.author} sizes="32px" class="size-8" />
    </div>

    <div class="min-w-0 flex-1">
      <ViewerChatHeader author={row.author} time={row.createdAt} />

      <div
        class="relative mt-1 flex max-w-xl flex-col gap-1 rounded-xl border border-border/70 px-3 py-2.5 transition-colors [@media(hover:hover)]:hover:bg-muted/40"
      >
        {#if conversation.href === null}
          <p class={TITLE_CLASS}>{title}</p>
        {:else}
          <a
            href={conversation.href}
            class={[
              TITLE_CLASS,
              "rounded-sm after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
            ]}
            aria-label={m.connect_viewer_chat_conversation_open({ title })}
          >
            {title}
          </a>
        {/if}

        {#if row.excerpt.trim() !== ""}
          <p class="line-clamp-2 text-pretty text-[13px] leading-5 text-foreground/80">
            {row.excerpt}
          </p>
        {/if}

        <p class="truncate text-xs leading-4 text-muted-foreground tabular-nums">{activity}</p>
      </div>
    </div>
  </div>
</div>
