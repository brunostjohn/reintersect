<script module lang="ts">
  import type { ChatPromise } from "$lib/components/dms/promises/promises";

  const NO_PROMISES: ReadonlyArray<ChatPromise> = [];
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import FollowUpMarker from "$lib/components/dms/followUps/FollowUpMarker.svelte";
  import PromiseChip from "$lib/components/dms/promises/PromiseChip.svelte";
  import { useChatExtras } from "./chatExtras.svelte";

  interface Props {
    messageId: string;
    live: boolean;
    class?: string;
  }

  const { messageId, live, class: className }: Props = $props();

  const extras = useChatExtras();
  const interaction = useChatInteraction();

  const promises = $derived(extras?.promises?.forMessage(messageId) ?? NO_PROMISES);
  const followUp = $derived(extras?.followUps?.forMessage(messageId));
</script>

{#if extras && (promises.length > 0 || followUp)}
  <div
    class={cn("flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-1", className)}
    data-chat-extras=""
  >
    {#each promises as promise (promise.id)}
      <PromiseChip
        {promise}
        now={extras.now()}
        {live}
        onDone={() => extras.promises?.markDone(promise)}
        onDrop={() => extras.promises?.drop(promise)}
        onReopen={() => extras.promises?.reopen(promise)}
        onjump={interaction.jumpToMessage}
      />
    {/each}

    {#if followUp}
      <FollowUpMarker {followUp} now={extras.now()} />
    {/if}
  </div>
{/if}
