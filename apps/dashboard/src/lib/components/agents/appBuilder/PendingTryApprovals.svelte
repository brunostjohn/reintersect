<script lang="ts">
  import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
  import { pendingTryParts } from "./appBuilderParts";
  import PendingTryApproval from "./PendingTryApproval.svelte";

  interface Props {
    items: readonly IndexedChainPart[];
    fullParts: ReadonlyMap<number, ChainPart>;
    conversationId: string;
  }

  const { items, fullParts, conversationId }: Props = $props();

  const pending = $derived(pendingTryParts(items, fullParts));
</script>

{#if pending.length > 0}
  <div class="flex flex-col gap-2 pt-3">
    {#each pending as { part, partIndex } (`${partIndex}:${part.toolCallId}`)}
      <PendingTryApproval {part} {conversationId} />
    {/each}
  </div>
{/if}
