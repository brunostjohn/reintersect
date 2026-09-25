<script lang="ts">
  import type { AgentMemorySummaryKind } from "$lib/analytics";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton, useTimestamp } from "@reintersect/ui";
  import MemoryProfileSummary from "$lib/components/ui/settings/parts/memory/MemoryProfileSummary.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    summary: string;
    summaryKind?: AgentMemorySummaryKind;
    updatedAt: number | null;
    status: "loading" | "failed" | "ready";
    onretry: () => void;
  }

  const { summary, summaryKind, updatedAt, status, onretry }: Props = $props();

  const agentNoun = useAgentNoun();

  const SUMMARY_LINES = ["w-full", "w-11/12", "w-2/3"];

  const hasSummary = $derived(summary.trim().length > 0);
  const updatedDate = $derived(new Date(updatedAt ?? Date.now()));
  const updated = useTimestamp(() => ({ time: updatedDate }));
</script>

<section
  aria-busy={status === "loading"}
  aria-label={m.settings_agents_workspace_summary_heading()}
  class="overflow-hidden rounded-xl border border-muted-foreground/20"
  {...testIdProps("workspaceMemorySummary")}
>
  <header class="flex items-baseline justify-between gap-3 px-4 py-4 sm:px-5">
    <h3 class="text-sm font-medium">{m.settings_agents_workspace_summary_heading()}</h3>
    {#if status === "loading"}
      <span class="shrink-0 text-[11px] leading-tight">
        <Skeleton class="inline-block h-2.5 w-24 align-middle" />
      </span>
    {:else if status === "ready" && hasSummary && updatedAt !== null}
      <time
        class="shrink-0 text-[11px] leading-tight tabular-nums text-muted-foreground"
        datetime={updatedDate.toISOString()}
        title={updatedDate.toLocaleString()}
        >{m.common_status_updated_at({ time: updated.time })}</time
      >
    {/if}
  </header>

  <div class="border-t border-border/60 px-4 py-4 sm:px-5">
    {#if status === "loading"}
      {#each SUMMARY_LINES as line (line)}
        <span class="block text-[13px] leading-relaxed" data-testid="summary-skeleton-line">
          <Skeleton class="inline-block h-3 align-middle {line}" />
        </span>
      {/each}
    {:else if status === "failed"}
      <p class="text-[13px] text-muted-foreground" role="status">
        {m.settings_agents_workspace_summary_load_failed()}
      </p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-2 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={onretry}
      >
        {m.common_actions_try_again()}
      </Button>
    {:else if !hasSummary}
      <p class="text-[13px]" role="status">
        {m.settings_agents_workspace_summary_empty({ nounPlural: agentNoun.lowerPlural })}
      </p>
      <p class="mt-1 text-xs text-muted-foreground">
        {m.settings_agents_workspace_summary_empty_hint()}
      </p>
    {:else}
      <MemoryProfileSummary {summary} {summaryKind} />
    {/if}
  </div>
</section>
