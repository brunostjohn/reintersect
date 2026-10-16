<script lang="ts">
  import type { IntegrationToolPart } from "./types";
  import IntegrationRequestCard from "./IntegrationRequestCard.svelte";
  import { useIntegrationRequest } from "./integrationRequest.svelte";

  interface Props {
    part: IntegrationToolPart;
    conversationId: string;
  }

  const { part, conversationId }: Props = $props();

  const integration = useIntegrationRequest({
    conversationId: () => conversationId,
    toolCallId: () => part.toolCallId,
    part: () => part,
  });

  const waiting = $derived(
    integration.inputRequest !== undefined || integration.approval?.status === "pending",
  );
</script>

{#if waiting}
  <div class="animate-chain-step-reveal motion-reduce:animate-none">
    <IntegrationRequestCard {integration} />
  </div>
{/if}
