<script lang="ts">
  import type { ConversationCore } from "./conversationCore.svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { ShareConversationPopover } from "$lib/components/agents/sharing";
  import CopiedFromChip from "./CopiedFromChip.svelte";
  import StartedFromChip from "./StartedFromChip.svelte";

  interface Props {
    core: ConversationCore;
  }

  const { core }: Props = $props();
</script>

<div class="pointer-events-none absolute inset-x-4 top-3 z-20 flex items-start gap-3">
  <div
    class="flex min-w-0 flex-1 flex-col items-start gap-2 [&>*]:pointer-events-auto [&>*]:max-w-full"
  >
    {#if core.convo.current?.copiedFromId != null}
      <CopiedFromChip copiedFromId={core.convo.current.copiedFromId} />
    {/if}
    {#if core.convo.current?.initiatedFromPostId != null}
      <StartedFromChip postId={core.convo.current.initiatedFromPostId} />
    {/if}
  </div>
  {#if core.convo.current !== undefined && core.conversationId !== undefined}
    <div class="pointer-events-auto shrink-0">
      <ShareConversationPopover
        conversationId={core.conversationId}
        onLeft={() => goto(resolve("/agents"))}
      />
    </div>
  {/if}
</div>
