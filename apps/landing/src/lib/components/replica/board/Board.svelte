<script module lang="ts">
  const LANE_FADE_PX = 48;

  const LANE_FADE_RAMP = 8;
</script>

<script lang="ts">
  import type { BoardProps } from "$lib/components/replica/types";
  import { PHASE_LABELS } from "$lib/components/replica/base/chrome";
  import { clamp01 } from "$lib/components/replica/base/motion";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import BoardCardSlot from "./BoardCardSlot.svelte";
  import { type BoardColumn, boardColumns, openingColumn } from "./board";

  const { cards, compact, viewer = "maya", scroll = 0 }: BoardProps = $props();

  const columns = $derived(boardColumns(cards));
  const opening = $derived(openingColumn(columns));
  const offset = $derived(clamp01(scroll));
  const fadeStart = $derived(LANE_FADE_PX * clamp01(offset * LANE_FADE_RAMP));
  const fadeEnd = $derived(LANE_FADE_PX * clamp01((1 - offset) * LANE_FADE_RAMP));
  const laneMask = $derived(
    `linear-gradient(to right, transparent, #000 ${fadeStart}px, #000 calc(100% - ${fadeEnd}px), transparent)`,
  );
</script>

{#snippet laneHeading(column: BoardColumn)}
  <PhaseGlyph phase={column.phase} size={14} />
  <span class="min-w-0 truncate">{PHASE_LABELS[column.phase]}</span>
  <span class="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
    {column.count}
  </span>
{/snippet}

{#if compact}
  <section class="flex flex-1 flex-col" data-board-phone="" data-demo={TARGETS.board}>
    <div class="flex min-w-0 shrink-0 gap-1 overflow-hidden px-3 py-2">
      {#each columns as column (column.phase)}
        <span
          class={[
            "flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium leading-5",
            column.phase === opening.phase
              ? "bg-muted text-foreground"
              : "text-muted-foreground",
          ]}
        >
          {@render laneHeading(column)}
        </span>
      {/each}
    </div>

    <div class="min-h-0 flex-1 px-3">
      <ul class="pb-6 pt-1">
        {#each opening.cards as display, index (display.card.conversation)}
          <BoardCardSlot
            {display}
            {viewer}
            gap={index === opening.cards.length - 1 ? "pb-3" : "pb-1.5"}
          />
        {/each}
      </ul>
    </div>
  </section>
{:else}
  <section class="relative h-full min-h-0" data-circle-chat-view="board" data-demo={TARGETS.board}>
    <div
      class="@container h-full min-h-0 overflow-hidden"
      style:mask-image={laneMask}
      data-board-lanes=""
    >
      <div
        class="flex h-full min-h-0 w-max gap-5 px-4 pb-4 pt-3"
        style:transform="translateX(calc({offset} * (100cqw - 100%)))"
      >
        {#each columns as column (column.phase)}
          <div class="flex h-full min-h-0 shrink-0 flex-col gap-1" data-board-group={column.phase}>
            <div class="flex min-h-0 flex-1 gap-2">
              <section
                class="relative flex h-full min-h-0 w-[17rem] shrink-0 flex-col rounded-xl border border-border bg-card"
                data-board-lane={column.phase}
              >
                <p
                  class="flex h-9 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium leading-5"
                >
                  {@render laneHeading(column)}
                </p>

                <div class="min-h-0 flex-1 overflow-hidden px-1.5 pb-1.5">
                  <ul>
                    {#each column.cards as display, index (display.card.conversation)}
                      <BoardCardSlot
                        {display}
                        {viewer}
                        gap={index === column.cards.length - 1 ? "" : "pb-1.5"}
                      />
                    {/each}
                  </ul>
                </div>
              </section>
            </div>
          </div>
        {/each}
      </div>
    </div>
  </section>
{/if}
