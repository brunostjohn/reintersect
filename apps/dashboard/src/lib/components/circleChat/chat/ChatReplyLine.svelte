<script lang="ts">
  import type { InlineReplyTarget } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { ActorAvatar } from "$lib/components/identity";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import ReplyLineFrame, { REPLY_LINE_JUMP_CLASS } from "./ReplyLineFrame.svelte";

  interface Props {
    target: InlineReplyTarget;
    class?: string;
  }

  const { target, class: className }: Props = $props();

  const interaction = useChatInteraction();

  const snippet = $derived.by(() => {
    if (target.kind !== "message") return "";
    if (target.snippet.trim() !== "") return target.snippet;

    return m.circle_chat_stream_reply_attachments({ count: target.attachmentCount });
  });
</script>

<ReplyLineFrame class={className} data-chat-reply-line="">
  {#if target.kind === "message"}
    <button
      type="button"
      class={REPLY_LINE_JUMP_CLASS}
      aria-label={m.circle_chat_stream_reply_jump({ name: target.author.name, snippet })}
      data-chat-reply-jump={target.messageId}
      onclick={() => interaction.revealMessage(target.messageId)}
    >
      <ActorAvatar identity={target.author.identity} sizes="16px" class="size-4 shrink-0" />
      <span class="shrink-0 font-medium text-foreground/80">{target.author.name}</span>
      <span class="min-w-0 truncate">{snippet}</span>
    </button>
  {:else}
    <span class="min-w-0 truncate">{m.circle_chat_stream_reply_unavailable()}</span>
  {/if}
</ReplyLineFrame>
