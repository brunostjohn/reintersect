<script lang="ts">
  import type { CallSummary } from "@reintersect/calls";
  import { summaryCountsLabel } from "./callSummaryCounts";

  interface Props {
    summary: CallSummary;
  }

  const { summary }: Props = $props();

  const counts = $derived(summaryCountsLabel(summary));
</script>

<div class="flex flex-col gap-1.5">
  <div class="flex flex-col gap-1">
    <h3 class="text-sm font-semibold [text-wrap:balance]">{summary.headline}</h3>
    <p class="line-clamp-3 text-sm leading-relaxed text-foreground/90 [text-wrap:pretty]">
      {summary.overview.text}
    </p>
  </div>

  {#if counts}
    <p class="text-xs text-muted-foreground tabular-nums">{counts}</p>
  {/if}
</div>
