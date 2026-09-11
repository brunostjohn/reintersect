<script lang="ts">
  import type { ChapterId } from "./types";
  import { chapterBeats, getChapterDuration } from "./chapter-timeline";

  interface Props {
    chapter: ChapterId;
    elapsedMs: number;
    settled: boolean;
  }

  const { chapter, elapsedMs, settled }: Props = $props();

  const beats = $derived(chapterBeats(chapter));
  const durationMs = $derived(getChapterDuration(chapter));
  const fills = $derived(
    beats.map((beat, index) => {
      if (settled) return 1;

      const start = index === 0 ? 0 : beat.at;
      const end = beats[index + 1]?.at ?? durationMs;

      return Math.max(0, Math.min(1, (elapsedMs - start) / Math.max(1, end - start)));
    }),
  );
</script>

{#if beats.length > 0}
  <div
    class="chapter-beat-rail"
    data-chapter-beat-rail={chapter}
    data-beat-count={beats.length}
    aria-hidden="true"
  >
    {#each beats as beat, index (beat.id)}
      <span class="chapter-beat" data-beat={beat.id} data-beat-fill={fills[index].toFixed(3)}>
        <span class="chapter-beat-fill" style:transform={`scaleX(${fills[index]})`}></span>
      </span>
    {/each}
  </div>
{/if}
