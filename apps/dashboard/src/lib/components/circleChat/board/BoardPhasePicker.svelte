<script lang="ts">
  import type { BoardGroup, BoardPhase } from "./boardColumns";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import { viewPillClass } from "$lib/components/circleChat/primitives/viewControls";

  interface Props {
    groups: ReadonlyArray<BoardGroup>;
    phase: BoardPhase;
    onselect: (phase: BoardPhase) => void;
  }

  const { groups, phase, onselect }: Props = $props();
</script>

<fieldset
  aria-label={m.circle_chat_views_board_phase_picker()}
  class="flex min-w-0 shrink-0 gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
  data-board-phase-picker=""
>
  {#each groups as group (group.phase)}
    {@const selected = group.phase === phase}
    <button
      type="button"
      aria-pressed={selected}
      class={cn(viewPillClass(selected), "h-9")}
      onclick={() => onselect(group.phase)}
    >
      <PhaseGlyph phase={group.phase} />
      {phaseLabel(group.phase)}
      <span class="text-xs font-normal tabular-nums text-muted-foreground">{group.count}</span>
    </button>
  {/each}
</fieldset>
