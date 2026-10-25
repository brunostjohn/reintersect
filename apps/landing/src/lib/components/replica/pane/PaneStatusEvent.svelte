<script lang="ts">
  import type { StoryPhase } from "$lib/story/types";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";

  interface Props {
    phase: StoryPhase;
    label: string;
    time: string;
  }

  const { phase, label, time }: Props = $props();
</script>

<div class="flex min-w-0 items-center gap-3 text-[13px] leading-5 text-muted-foreground">
  <span class="flex w-8 shrink-0 justify-center"><PhaseGlyph {phase} size={14} /></span>
  <span class="flex min-w-0 items-center gap-1.5">
    <span class="min-w-0 truncate">{label}</span>
    <span>·</span>
    <span class="shrink-0 text-[0.65rem] leading-none tabular-nums text-muted-foreground sm:text-xs"
      >{time}</span
    >
  </span>
</div>
