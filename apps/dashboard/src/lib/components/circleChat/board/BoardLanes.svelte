<script lang="ts">
  import type { Snippet } from "svelte";
  import type { BoardGroup, BoardItem } from "./boardColumns";
  import type { BoardInteractions } from "./boardInteractions.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import BoardLane from "./BoardLane.svelte";
  import { HorizontalOverflow } from "./horizontalOverflow.svelte";

  interface Props {
    groups: ReadonlyArray<BoardGroup>;
    board: BoardInteractions;
    card: Snippet<[BoardItem]>;
  }

  const { groups, board, card }: Props = $props();

  const tiered = $derived(groups.some(({ columns }) => columns.length > 1));

  const overflow = new HorizontalOverflow();
</script>

<div
  class="board-lanes flex h-full min-h-0 gap-5 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 pb-4 pt-3"
  data-board-lanes=""
  data-overflow-start={overflow.start ? "" : undefined}
  data-overflow-end={overflow.end ? "" : undefined}
  {@attach overflow.attach}
>
  {#each groups as group (group.phase)}
    <div class="flex h-full min-h-0 shrink-0 flex-col gap-1" data-board-group={group.phase}>
      {#if tiered}
        <div class="flex h-5 shrink-0 items-center gap-2 px-1" aria-hidden="true">
          {#if group.columns.length > 1}
            <span class="text-[11px] font-medium leading-4 text-muted-foreground">
              {phaseLabel(group.phase)}
            </span>
            <span class="h-px min-w-4 flex-1 bg-border/70"></span>
          {/if}
        </div>
      {/if}

      <div class="flex min-h-0 flex-1 gap-2">
        {#each group.columns as column (column.key)}
          <BoardLane
            {column}
            {card}
            entries={board.entries(column)}
            carried={board.carried}
            reveal={board.reveal(column)}
            dropState={board.dropState(column)}
          />
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  .board-lanes {
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--board-fade-start),
      #000 calc(100% - var(--board-fade-end)),
      transparent
    );
    transition:
      --board-fade-start 240ms cubic-bezier(0.33, 1, 0.68, 1),
      --board-fade-end 240ms cubic-bezier(0.33, 1, 0.68, 1);
  }

  .board-lanes[data-overflow-start] {
    --board-fade-start: 48px;
  }

  .board-lanes[data-overflow-end] {
    --board-fade-end: 48px;
  }

  @media (prefers-reduced-motion: reduce) {
    .board-lanes {
      transition: none;
    }
  }
</style>
