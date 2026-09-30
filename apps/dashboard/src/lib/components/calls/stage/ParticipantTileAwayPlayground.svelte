<script lang="ts">
  import type { CallAwayState, CallParticipantView } from "$lib/components/calls/types";
  import { untrack } from "svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import ParticipantTile from "./ParticipantTile.svelte";
  import { provideStageAway } from "./stageAway";

  interface Props {
    participant: CallParticipantView;
    untilMs: number;
    size?: "grid" | "strip" | "spotlight";
    widths?: readonly string[];
  }

  const { participant, untilMs, size = "grid", widths }: Props = $props();

  const tileWidths = $derived(widths ?? [size === "strip" ? "w-48" : "w-[480px]"]);

  let away = $state<CallAwayState | null>(
    untrack(() => ({ untilMs, sinceMs: Date.now() - 2 * 60_000 })),
  );

  provideStageAway({
    get away() {
      return away;
    },
    comeBack: () => (away = null),
  });
</script>

<CallStoryFrame class="flex flex-col items-start gap-3 p-6">
  {#each tileWidths as width (width)}
    <ParticipantTile {participant} pinned={false} {size} onPin={() => undefined} class={width} />
  {/each}
</CallStoryFrame>
