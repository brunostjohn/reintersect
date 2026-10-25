<script lang="ts">
  import type { StoryPhase } from "$lib/story/types";
  import { clamp01, EASE_OUT, lerp } from "./motion";
  import PhaseGlyph from "./PhaseGlyph.svelte";

  interface Props {
    from: StoryPhase;
    to: StoryPhase;
    progress: number;
    size?: number;
  }

  const { from, to, progress, size = 12 }: Props = $props();

  const shown = $derived(from === to ? 1 : clamp01(progress));
  const moved = $derived(EASE_OUT(shown));
</script>

<span class="inline-grid shrink-0 place-items-center [&>*]:[grid-area:1/1]">
  {#if shown < 1}
    <span
      class="inline-flex"
      style:opacity={shown > 0 ? 1 - moved : undefined}
      style:transform={shown > 0 ? `scale(${lerp([1, 0.6], moved)})` : undefined}
    >
      <PhaseGlyph phase={from} {size} />
    </span>
  {/if}

  {#if shown > 0}
    <span
      class="inline-flex"
      style:opacity={shown < 1 ? moved : undefined}
      style:transform={shown < 1 ? `scale(${lerp([0.6, 1], moved)})` : undefined}
    >
      <PhaseGlyph phase={to} {size} />
    </span>
  {/if}
</span>
