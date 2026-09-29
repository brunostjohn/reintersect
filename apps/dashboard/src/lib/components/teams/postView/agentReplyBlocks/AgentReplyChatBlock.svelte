<script lang="ts">
  import type { AgentBlockBodyProps } from "@reintersect/tiptap-svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import MessageSquareOff from "@lucide/svelte/icons/message-square-off";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import AgentReplyChatCard from "./AgentReplyChatCard.svelte";

  const LINE_CLASS = "text-[13px] leading-[1.4] text-muted-foreground";
  const TITLE_CLASS = "truncate text-[15px] font-medium leading-5";

  const { id, live }: AgentBlockBodyProps = $props();

  const chat = useZeroQuery(() => queries.ai.chatCard({ id }), { ttl: "1m" });

  const card = $derived(chat.current);
</script>

<div class="min-w-0">
  {#if card}
    <AgentReplyChatCard {card} {live} />
  {:else if chat.error}
    <p
      class="flex min-w-0 items-center gap-2.5 px-4 py-3.5 {LINE_CLASS}"
      data-chat-card-state="error"
    >
      <span class="flex size-6 shrink-0 items-center justify-center">
        <CircleAlert class="size-3.5" aria-hidden="true" />
      </span>
      <span class="min-w-0 truncate">{m.circles_agent_chat_block_error()}</span>
    </p>
  {:else if chat.notFound}
    <div class="flex min-w-0 gap-2.5 px-4 py-3.5" data-chat-card-state="unavailable">
      <span
        class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
      >
        <MessageSquareOff class="size-3" aria-hidden="true" />
      </span>
      <div class="min-w-0 flex-1 space-y-1">
        <p class="{TITLE_CLASS} text-foreground">
          {m.circles_agent_chat_block_unavailable_title()}
        </p>
        <p class={LINE_CLASS}>{m.circles_agent_chat_block_unavailable_detail()}</p>
      </div>
    </div>
  {:else}
    <div
      role="status"
      aria-label={m.circles_agent_chat_block_loading()}
      aria-busy="true"
      data-chat-card-state="loading"
    >
      <div class="flex min-w-0 gap-2.5 px-4 py-3.5">
        <Skeleton class="size-6 shrink-0 rounded-full" />
        <div class="min-w-0 flex-1">
          <div class="flex h-5 items-center"><Skeleton class="h-3.5 w-2/5" /></div>
          <div class="mt-1 flex h-[17.5px] items-center"><Skeleton class="h-3 w-3/5" /></div>
          <div class="mt-2 flex h-5 items-center"><Skeleton class="h-3 w-4/5" /></div>
        </div>
      </div>
      <div
        class="flex h-[37px] items-center gap-3 border-t border-[color:var(--thread-rule,hsl(var(--border)/0.7))] px-4"
      >
        <Skeleton class="h-3 w-28" />
        <Skeleton class="ml-auto h-3 w-12" />
      </div>
    </div>
  {/if}
</div>
