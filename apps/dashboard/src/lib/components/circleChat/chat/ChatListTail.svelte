<script lang="ts">
  import type { ChatTailState } from "./chatTail.svelte";
  import type { StagedSource } from "./StagedMessages.svelte";
  import AppInvocationMessages from "$lib/components/circleChat/apps/invocations/AppInvocationMessages.svelte";
  import ChatTypingSlot, { CHAT_TYPING_SLOT_PX } from "./ChatTypingSlot.svelte";
  import StagedMessages from "./StagedMessages.svelte";

  interface Props {
    tail: ChatTailState;
    source: StagedSource;
    bottom: number;
    listed: (messageId: string) => boolean;
    inline?: boolean;
    now?: number;
  }

  const { tail, source, bottom, listed, inline = false, now }: Props = $props();

  const invocationsBottom = $derived(bottom - tail.stagedHeight - tail.invocationsHeight);
</script>

<div
  class="absolute inset-x-0 translate-y-full"
  style:bottom="{bottom}px"
  data-chat-staged-messages=""
>
  <StagedMessages
    {source}
    latest={tail.latest}
    heights={tail.stagedHeights}
    shown={tail.stagedShown}
    {listed}
    {now}
  />
</div>

<div class="absolute inset-x-0" style:bottom="{invocationsBottom}px">
  {#if tail.typingShown}
    <AppInvocationMessages
      invocations={tail.invocations}
      heights={tail.invocationHeights}
      {inline}
    />
  {/if}
</div>

<div class="absolute inset-x-0" style:bottom="{invocationsBottom - CHAT_TYPING_SLOT_PX}px">
  <ChatTypingSlot shown={tail.typingShown} latestAgentMessageId={tail.latestAgentMessageId} />
</div>
