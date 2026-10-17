<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import { cn } from "@reintersect/ui/utils";
  import AgentKindChip from "./AgentKindChip.svelte";
  import {
    AGENT_META_CHIP_CLASS,
    formatAgentModelName,
    formatReasoningEffort,
    providerIconFor,
  } from "./conversationMeta";

  interface Props {
    conversationType: ConversationType;
    modelProvider: string | null;
    modelId: string | null;
    reasoningEffort: string | null;
  }

  const { conversationType, modelProvider, modelId, reasoningEffort }: Props = $props();

  const ProviderIcon = $derived(
    conversationType === "reintersect" ? providerIconFor(modelProvider) : undefined,
  );
  const modelName = $derived(formatAgentModelName(modelId));
  const effortLabel = $derived(formatReasoningEffort(reasoningEffort));
</script>

<AgentKindChip agent={conversationType} />
{#if ProviderIcon || modelName}
  <span class={cn(AGENT_META_CHIP_CLASS, "min-w-0 shrink")}>
    {#if ProviderIcon}
      <ProviderIcon class="size-3 shrink-0" />
    {/if}
    {#if modelName}
      <span class="truncate">{modelName}</span>
    {/if}
  </span>
{/if}
{#if effortLabel}
  <span class={AGENT_META_CHIP_CLASS}>{effortLabel}</span>
{/if}
