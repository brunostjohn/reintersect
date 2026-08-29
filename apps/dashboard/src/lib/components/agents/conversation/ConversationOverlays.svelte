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

{#if core.convo.current !== undefined && core.conversationId !== undefined}
  <div class="absolute right-4 top-3 z-20">
    <ShareConversationPopover
      conversationId={core.conversationId}
      onLeft={() => goto(resolve("/agents"))}
    />
  </div>
{/if}

{#if core.convo.current?.copiedFromId != null || core.convo.current?.initiatedFromPostId != null}
  {@const convo = core.convo.current}
  <div class="absolute left-4 top-3 z-20 flex items-center gap-2">
    {#if convo.copiedFromId != null}
      <CopiedFromChip copiedFromId={convo.copiedFromId} />
    {/if}
    {#if convo.initiatedFromPostId != null}
      <StartedFromChip postId={convo.initiatedFromPostId} />
    {/if}
  </div>
{/if}
