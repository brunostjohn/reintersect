<script lang="ts">
  import type { AgentConversationFilter } from "@reintersect/zero";
  import { cn } from "@reintersect/ui";
  import {
    AGENT_CONVERSATION_FILTER_COUNT_LIMIT,
    getAgentConversationsFilterCountQuery,
  } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    filter?: AgentConversationFilter | null;
  }

  let { filter = $bindable(null) }: Props = $props();

  const runningQuery = useZeroQuery(() => getAgentConversationsFilterCountQuery("running"));
  const failedQuery = useZeroQuery(() => getAgentConversationsFilterCountQuery("failed"));

  const clampedCount = (length: number | undefined) => {
    if (!length) return undefined;
    if (length >= AGENT_CONVERSATION_FILTER_COUNT_LIMIT) return "99+";

    return String(length);
  };

  const runningCount = $derived(clampedCount(runningQuery.current?.length));
  const failedCount = $derived(clampedCount(failedQuery.current?.length));
</script>

{#snippet segment(
  label: string,
  value: AgentConversationFilter | null,
  count?: string,
  countClass?: string,
)}
  <button
    type="button"
    class={cn(
      "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:px-3 [@media(pointer:coarse)]:text-sm",
      filter === value
        ? "bg-muted text-foreground"
        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
    )}
    aria-pressed={filter === value}
    onclick={() => {
      filter = value;
    }}
  >
    <span>{label}</span>
    {#if count}
      <span class={cn("tabular-nums", countClass ?? "text-muted-foreground")}>{count}</span>
    {/if}
  </button>
{/snippet}

<fieldset aria-label="Filter conversations" class="flex w-fit items-center gap-1">
  {@render segment("All", null)}

  {@render segment("Running", "running", runningCount)}

  {@render segment("Failed", "failed", failedCount, "text-destructive")}
</fieldset>
