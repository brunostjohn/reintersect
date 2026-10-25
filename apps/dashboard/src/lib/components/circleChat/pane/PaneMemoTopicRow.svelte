<script lang="ts">
  import type { PaneMemoTopic } from "./paneMemoTopic";
  import Mic from "@lucide/svelte/icons/mic";
  import { m } from "@reintersect/copy/messages";
  import { chatMessagePath } from "@reintersect/effect/schema";
  import { Timestamp } from "@reintersect/ui";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";

  interface Props {
    memo: PaneMemoTopic;
    at: number;
  }

  const { memo, at }: Props = $props();

  const interaction = useChatInteraction();

  const label = $derived.by(() => {
    if (memo.sender.kind === "viewer") return m.circle_chat_pane_memo_topic_yours();
    if (memo.sender.kind === "member") {
      return m.circle_chat_pane_memo_topic_by({ name: memo.sender.name });
    }

    return m.circle_chat_pane_memo_topic();
  });
  const href = $derived(
    memo.messageId === null
      ? null
      : chatMessagePath({ teamSlug: interaction.teamSlug, messageId: memo.messageId }),
  );

  const showInChat = (event: MouseEvent) => {
    if (memo.messageId === null) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    interaction.jumpToMessage(memo.messageId);
  };
</script>

<div
  class="flex min-w-0 flex-col px-4 py-1.5 text-[13px] leading-5 text-muted-foreground"
  data-circle-pane-memo-topic=""
>
  <div class="flex min-w-0 items-center gap-3">
    <span class="flex w-8 shrink-0 justify-center" aria-hidden="true">
      <Mic class="size-3.5" />
    </span>

    <span class="flex min-w-0 flex-wrap items-center gap-x-1.5">
      {#if href !== null}
        <a
          {href}
          class="min-w-0 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={showInChat}
        >
          {label}
        </a>
      {:else}
        <span class="min-w-0">{label}</span>
      {/if}
      <span aria-hidden="true">·</span>
      <Timestamp
        size="xs"
        time={at}
        variant="timeOfDay"
        live={false}
        class="shrink-0 tabular-nums"
      />
    </span>
  </div>

  {#if memo.topic}
    <div class="ms-11 flex min-w-0 flex-col [text-wrap:pretty]" data-circle-pane-memo-topic-text="">
      <p class="font-medium text-foreground/90">{memo.topic.title}</p>
      <p class="text-foreground/80">{memo.topic.summary}</p>
    </div>
  {/if}
</div>
