<script lang="ts">
  import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
  import { Array, Option } from "effect";
  import { connectorItemsOf, isWaitingItem } from "$lib/components/agents/parts/connectorItems";
  import { pendingRequestParts } from "./integrationToolParts";
  import PendingExecuteRequests from "./PendingExecuteRequests.svelte";
  import PendingIntegrationRequest from "./PendingIntegrationRequest.svelte";

  interface Props {
    items: readonly IndexedChainPart[];
    fullParts: ReadonlyMap<number, ChainPart>;
    conversationId: string;
  }

  const { items, fullParts, conversationId }: Props = $props();

  const pending = $derived(pendingRequestParts(items, fullParts));
  const executing = $derived(
    Array.filterMap(items, ({ part, partIndex }) => {
      const full = fullParts.get(partIndex) ?? part;

      return full.type === "tool-ExecuteConnectorTools" &&
        Array.some(connectorItemsOf(full), isWaitingItem)
        ? Option.some({ part: full, partIndex })
        : Option.none();
    }),
  );
</script>

{#if pending.length > 0 || executing.length > 0}
  <div class="flex flex-col gap-2 pt-3">
    {#each pending as { part, partIndex } (`${partIndex}:${part.toolCallId}`)}
      <PendingIntegrationRequest {part} {conversationId} />
    {/each}
    {#each executing as { part, partIndex } (`${partIndex}:${part.toolCallId}`)}
      <PendingExecuteRequests {part} {conversationId} />
    {/each}
  </div>
{/if}
