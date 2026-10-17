<script module lang="ts">
  const CARD_ROW_ESTIMATE_PX = 110;

  const HEADING_ROW_PX = 42;

  const LIST_START_PX = 4;

  const LIST_END_PX = 24;

  const CARD_PAD_PX = 6;

  const COLUMN_END_PAD_PX = 12;

  const OVERSCAN = 4;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { BoardGroup, BoardItem, BoardPhase } from "./boardColumns";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Option } from "effect";
  import { MediaQuery } from "svelte/reactivity";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import BoardPhasePicker from "./BoardPhasePicker.svelte";
  import { boardCardEstimate, PHONE_CARD_INSET_PX } from "./boardCardEstimate";
  import { openingPhase, phaseRows } from "./boardColumns";

  interface Props {
    groups: ReadonlyArray<BoardGroup>;
    card: Snippet<[BoardItem]>;
  }

  const { groups, card }: Props = $props();

  let picked = $state<BoardPhase>();
  let scroller = $state<HTMLDivElement>();
  let listWidth = $state(0);

  const phase = $derived(picked ?? openingPhase(groups));
  const group = $derived(
    Option.getOrUndefined(Array.findFirst(groups, (candidate) => candidate.phase === phase)),
  );
  const rows = $derived(group === undefined ? [] : phaseRows(group));
  const indexByKey = $derived(new Map(Array.map(rows, ({ key }, index) => [key, index])));
  const coarse = new MediaQuery("pointer: coarse");
  const estimates = $derived(
    Array.map(rows, (row) => {
      if (row.kind === "heading") return HEADING_ROW_PX;
      if (listWidth === 0) return CARD_ROW_ESTIMATE_PX;

      return (
        boardCardEstimate(row.item, {
          textWidth: listWidth - PHONE_CARD_INSET_PX,
          coarse: coarse.current,
        }) + (row.closesColumn ? COLUMN_END_PAD_PX : CARD_PAD_PX)
      );
    }),
  );

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLDivElement>(() => {
    const element = scroller;
    const current = rows;
    const sizes = estimates;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: (index: number) => sizes[index] ?? CARD_ROW_ESTIMATE_PX,
      getItemKey: (index: number) => current[index]?.key ?? index,
      paddingStart: LIST_START_PX,
      paddingEnd: LIST_END_PX,
      overscan: OVERSCAN,
    };
  });

  const shown = $derived(
    Array.filterMap(virtualizer.items, (item) =>
      Option.map(
        Option.flatMap(Option.fromNullable(indexByKey.get(String(item.key))), (index) =>
          Array.get(rows, index),
        ),
        (row) => ({ item, row }),
      ),
    ),
  );

  const measured = new Map<string, Attachment<HTMLDivElement>>();

  const measureFor = (key: string) => {
    const cached = measured.get(key);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexByKey.get(key) ?? -1);

    measured.set(key, attachment);

    return attachment;
  };

  $effect(() => {
    for (const key of [...measured.keys()]) {
      if (!indexByKey.has(key)) measured.delete(key);
    }
  });
</script>

<div class="flex h-full min-h-0 flex-col" data-board-phone="">
  <BoardPhasePicker {groups} {phase} onselect={(next) => (picked = next)} />

  <div
    bind:this={scroller}
    bind:clientWidth={listWidth}
    class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-3"
    data-board-phone-list=""
  >
    {#if rows.length > 0}
      <div class="relative" style:height="{virtualizer.totalSize}px">
        {#each shown as { item, row } (row.key)}
          <div
            class={cn(
              "absolute inset-x-0",
              row.kind === "card" && row.closesColumn ? "pb-3" : "pb-1.5",
            )}
            style:top="{item.start}px"
            data-index={item.index}
            {@attach measureFor(row.key)}
          >
            {#if row.kind === "heading"}
              {@const heading = row.column.label ?? phaseLabel(row.column.phase)}
              <h3 class="flex h-9 items-center gap-1.5 px-1 text-[13px] font-medium leading-5">
                <PhaseGlyph phase={row.column.phase} />
                <span class="min-w-0 truncate" title={heading}>{heading}</span>
                <span class="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                  {row.column.items.length}
                </span>
              </h3>
            {:else}
              {@render card(row.item)}
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <p class="mt-1 px-1 py-6 text-center text-[13px] leading-5 text-muted-foreground">
        {m.circle_chat_views_board_phase_empty()}
      </p>
    {/if}
  </div>
</div>
