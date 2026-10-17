<script module lang="ts">
  const CARD_ESTIMATE_PX = 104;

  const CARD_GAP_PX = 6;

  const OVERSCAN = 8;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { BoardColumn, BoardItem } from "./boardColumns";
  import type { BoardDropState, CarriedCard, LaneEntry } from "./boardDrag";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Option } from "effect";
  import { MediaQuery } from "svelte/reactivity";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import { boardCardEstimate, LANE_CARD_TEXT_PX } from "./boardCardEstimate";
  import { createLaneMotion } from "./laneMotion.svelte";

  interface Props {
    column: BoardColumn;
    card: Snippet<[BoardItem]>;
    entries: ReadonlyArray<LaneEntry>;
    carried: CarriedCard | null;
    reveal: string | null;
    dropState: BoardDropState;
  }

  const { column, card, entries, carried, reveal, dropState }: Props = $props();

  const headingId = $props.id();

  let scroller = $state<HTMLDivElement>();

  const label = $derived(column.label ?? phaseLabel(column.phase));
  const keys = $derived(Array.map(entries, ({ item }) => item.card.postId));
  const indexByKey = $derived(new Map(Array.map(keys, (key, index) => [key, index])));
  const coarse = new MediaQuery("pointer: coarse");
  const estimates = $derived(
    Array.map(entries, ({ item }) =>
      boardCardEstimate(item, { textWidth: LANE_CARD_TEXT_PX, coarse: coarse.current }),
    ),
  );
  const carriedHere = $derived(carried !== null && indexByKey.has(carried.postId) ? carried : null);

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;
    const rowKeys = keys;
    const sizes = estimates;
    const inFlight = carriedHere;

    if (element === undefined) return null;

    return {
      count: rowKeys.length,
      getScrollElement: () => element,
      estimateSize: (index: number) =>
        inFlight !== null && rowKeys[index] === inFlight.postId
          ? inFlight.height
          : (sizes[index] ?? CARD_ESTIMATE_PX),
      getItemKey: (index: number) => rowKeys[index] ?? index,
      gap: CARD_GAP_PX,
      overscan: OVERSCAN,
    };
  });
  const motion = createLaneMotion(() => keys);

  const rows = $derived(
    Array.filterMap(virtualizer.items, (item) =>
      Option.map(
        Option.flatMap(Option.fromNullable(indexByKey.get(String(item.key))), (index) =>
          Array.get(entries, index),
        ),
        (entry) => ({ item, entry, key: entry.item.card.postId }),
      ),
    ),
  );

  const measured = new Map<string, Attachment<HTMLLIElement>>();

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

  $effect(() => {
    if (reveal === null) return;

    const index = indexByKey.get(reveal);

    if (index !== undefined) virtualizer.scrollToIndex(index, { align: "auto" });
  });
</script>

<section
  aria-labelledby={headingId}
  class={cn(
    "relative flex h-full min-h-0 w-[17rem] shrink-0 flex-col rounded-xl border border-border bg-card transition-colors duration-150",
    dropState === "target" && "border-foreground/20 bg-muted/30 dark:bg-muted/20",
  )}
  data-board-lane={column.key}
  data-drop={dropState}
>
  <h3
    id={headingId}
    class="flex h-9 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium leading-5"
  >
    <PhaseGlyph phase={column.phase} />
    <span class="min-w-0 truncate" title={label}>{label}</span>
    <span class="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
      {column.items.length}
    </span>
  </h3>

  {#if dropState === "blocked"}
    <p
      class="absolute inset-x-1.5 top-9 z-10 rounded-lg border border-dashed border-border bg-background/95 px-2.5 py-2 text-xs leading-4 text-muted-foreground animate-in fade-in-0 duration-150 motion-reduce:animate-none dark:bg-muted/95"
      role="status"
    >
      {m.circle_chat_views_board_needs_decision()}
    </p>
  {/if}

  <div
    bind:this={scroller}
    class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-1.5 pb-1.5"
    data-board-lane-list=""
  >
    <ul class="relative" style:height="{virtualizer.totalSize}px">
      {#each rows as { item, entry, key } (key)}
        <li
          class="absolute inset-x-0"
          style:top="{item.start}px"
          data-index={item.index}
          aria-setsize={entries.length}
          aria-posinset={item.index + 1}
          {@attach measureFor(key)}
          {@attach motion.track(key)}
        >
          {#if entry.lifted}
            <div
              aria-hidden="true"
              class="rounded-lg border border-dashed border-border bg-background/50 dark:bg-white/[0.03]"
              style:height="{carried?.height ?? CARD_ESTIMATE_PX}px"
              data-board-slot={key}
            ></div>
          {:else}
            {@render card(entry.item)}
          {/if}
        </li>
      {/each}
    </ul>
  </div>
</section>
