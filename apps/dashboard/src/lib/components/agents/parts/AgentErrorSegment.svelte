<script lang="ts">
  import type { PartByType } from "./types";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
  import AgentLimitErrorCard from "$lib/components/agents/parts/AgentLimitErrorCard.svelte";
  import { waitsOnLimitReset } from "$lib/components/agents/parts/agentErrorPresentation";

  interface Props {
    data: NonNullable<PartByType<"data-agentError">["data"]>;
    conversationId: string | undefined;
    assistantMessageId: string;
    canWrite: boolean;
    onRetry?: () => void;
  }

  const { data, conversationId, assistantMessageId, canWrite, onRetry }: Props = $props();
</script>

{#if waitsOnLimitReset(data)}
  <AgentLimitErrorCard {data} {conversationId} {assistantMessageId} {canWrite} {onRetry} />
{:else}
  <AgentErrorCard {data} {canWrite} {onRetry} />
{/if}
