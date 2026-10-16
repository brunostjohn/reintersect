<script lang="ts">
  import type { PartByType } from "$lib/components/agents/parts/types";
  import { Array, Option } from "effect";
  import { connectorItemsOf, isWaitingItem } from "$lib/components/agents/parts/connectorItems";
  import { useExecuteApprovals, useExecuteRequests } from "./executeRequests.svelte";
  import IntegrationRequestCard from "./IntegrationRequestCard.svelte";

  interface Props {
    part: PartByType<"tool-ExecuteConnectorTools">;
    conversationId: string;
  }

  const { part, conversationId }: Props = $props();

  const approvals = useExecuteApprovals({
    conversationId: () => conversationId,
    toolCallId: () => part.toolCallId,
  });

  const items = $derived(Array.filter(connectorItemsOf(part), isWaitingItem));
  const requests = useExecuteRequests({ approvals, items: () => items });
  const waiting = $derived(
    Array.filterMap(items, (item) =>
      Option.fromNullable(requests.requestFor(item)).pipe(
        Option.filter(
          (request) => request.inputRequest !== undefined || request.approval?.status === "pending",
        ),
        Option.map((request) => ({ index: item.index, request })),
      ),
    ),
  );
</script>

{#each waiting as { index, request } (index)}
  <div class="animate-chain-step-reveal motion-reduce:animate-none">
    <IntegrationRequestCard integration={request} />
  </div>
{/each}
