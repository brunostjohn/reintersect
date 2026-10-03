<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import AgentModelChips from "./AgentModelChips.svelte";
  import {
    AGENT_META_CHIP_CLASS,
    formatAgentModelName,
    formatReasoningEffort,
    providerIconFor,
  } from "./conversationMeta";

  interface Props {
    conversation: QueryResultType<typeof queries.ai.conversations>[number];
  }

  const { conversation }: Props = $props();

  const harness = $derived(conversation.conversationType !== "reintersect");
  const ProviderIcon = $derived(harness ? undefined : providerIconFor(conversation.modelProvider));
  const modelName = $derived(formatAgentModelName(conversation.modelId));
  const effortLabel = $derived(formatReasoningEffort(conversation.reasoningEffort));
  const messageCountLabel = $derived(
    conversation.messageCount > 0
      ? m.common_counts_messages({ count: conversation.messageCount })
      : undefined,
  );
</script>

{#if harness || ProviderIcon || modelName || effortLabel || messageCountLabel}
  <div class="mt-1 flex min-w-0 items-center gap-1 overflow-hidden text-muted-foreground">
    <AgentModelChips
      conversationType={conversation.conversationType}
      modelProvider={conversation.modelProvider}
      modelId={conversation.modelId}
      reasoningEffort={conversation.reasoningEffort}
    />
    {#if messageCountLabel}
      <span class={cn(AGENT_META_CHIP_CLASS, "min-w-0 shrink")}>
        <span class="truncate">{messageCountLabel}</span>
      </span>
    {/if}
  </div>
{/if}
