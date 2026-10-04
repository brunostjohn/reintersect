<script lang="ts">
  import type { ViewCallSummary } from "./types";
  import { recapSummaryCounts } from "@reintersect/recap-svelte/sections";
  import { Array } from "effect";

  interface Props {
    summary: ViewCallSummary;
  }

  const { summary }: Props = $props();

  const COUNT_SECTIONS = 3;

  const counts = $derived(Array.join(recapSummaryCounts(summary, COUNT_SECTIONS), " · "));
</script>

<div class="flex flex-col gap-1.5">
  <div class="flex flex-col gap-1">
    <h3 class="text-sm font-semibold [text-wrap:balance]">{summary.headline}</h3>
    <p class="line-clamp-3 text-sm leading-relaxed text-foreground/90 [text-wrap:pretty]">
      {summary.overview.text}
    </p>
  </div>

  {#if counts}
    <p class="text-xs tabular-nums text-muted-foreground">{counts}</p>
  {/if}
</div>
