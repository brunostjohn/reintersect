<script lang="ts">
  import type { InlineReplyTarget } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { ActorAvatar } from "$lib/components/identity";
  import { useChatInteraction } from "./chatInteraction.svelte";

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

<div
  class={cn(
    "relative mb-1 flex h-4 min-w-0 items-center pl-11 text-[12px] leading-4 text-muted-foreground",
    className,
  )}
  data-chat-reply-line=""
>
  <span
    aria-hidden="true"
    class="absolute left-4 top-2 h-3 w-6 rounded-tl-md border-l-[1.5px] border-t-[1.5px] border-muted-foreground/40"
  ></span>

  {#if target.kind === "message"}
    <button
      type="button"
      class="flex min-w-0 items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
</div>
