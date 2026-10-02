<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import AgentKindChip from "./AgentKindChip.svelte";
  import { formatAgentModelName, formatReasoningEffort, providerIconFor } from "./conversationMeta";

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

  const metaChipClass =
    "flex shrink-0 items-center gap-1 rounded border border-muted-foreground/20 px-1.5 py-0.5 text-[11px] leading-none";
</script>

{#if harness || ProviderIcon || modelName || effortLabel || messageCountLabel}
  <div class="mt-1 flex min-w-0 items-center gap-1 overflow-hidden text-muted-foreground">
    <AgentKindChip agent={conversation.conversationType} />
    {#if ProviderIcon || modelName}
      <span class={cn(metaChipClass, "min-w-0 shrink")}>
        {#if ProviderIcon}
          <ProviderIcon class="size-3 shrink-0" />
        {/if}
        {#if modelName}
          <span class="truncate">{modelName}</span>
        {/if}
      </span>
    {/if}
    {#if effortLabel}
      <span class={metaChipClass}>{effortLabel}</span>
    {/if}
    {#if messageCountLabel}
      <span class={cn(metaChipClass, "min-w-0 shrink")}>
        <span class="truncate">{messageCountLabel}</span>
      </span>
    {/if}
  </div>
{/if}
