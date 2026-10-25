<script lang="ts">
  import ClaudeGlyph from "$lib/components/replica/base/ClaudeGlyph.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const { prompt } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="prompt" {index}>
  <div class="flex items-center gap-2 border-b border-border/70 px-3 py-2 text-[13px]">
    <ClaudeGlyph class="size-3.5 text-[#d97757]" />
    <span class="font-semibold">{prompt.name}</span>
  </div>
  <div class="grid gap-1.5 px-3 py-2.5 font-mono text-[11px] leading-[1.6]">
    <div class="flex gap-1.5 rounded bg-muted/60 px-1.5 py-1">
      <span class="shrink-0 text-muted-foreground">&gt;</span>
      <div class="min-w-0">
        <p>{prompt.lead}</p>
        <p class="text-[#b39ddb]">{prompt.pasted}</p>
        <p>{prompt.ask}</p>
      </div>
    </div>
    {#each prompt.calls as call (call.query)}
      <div class="flex gap-1.5 px-1.5">
        <span class="shrink-0 text-[#3fb950]">⏺</span>
        <div class="min-w-0">
          <p class="break-all">{prompt.tool}(query: "{call.query}")</p>
          <p class="text-muted-foreground">⎿ {call.result}</p>
        </div>
      </div>
    {/each}
    <div class="flex gap-1.5 px-1.5">
      <span class="shrink-0">⏺</span>
      <p class="min-w-0">{prompt.reply}</p>
    </div>
    <div class="flex gap-1.5 rounded bg-muted/60 px-1.5 py-1">
      <span class="shrink-0 text-muted-foreground">&gt;</span>
      <p class="min-w-0">{prompt.followUp}<span class="compare-caret"></span></p>
    </div>
  </div>
</PileCard>
