<script module lang="ts">
  const ROW_PITCH_PX = 56;

  const SUMMARY_LINE_PX = 16;

  const SUMMARY_LINE_CHARS = 64;

  const ACTIVITY_LIST_TTL = "1m";
</script>

<script lang="ts">
  import type { ActivityItemRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ActivityEntry, ActivityFilter } from "./types";
  import { ACTIVITY_PAGE_SIZE, getActivityListPageQuery, queries } from "@reintersect/zero";
  import { tick } from "svelte";
  import { type ZeroVirtualListController, ZeroVirtualListTailed } from "$lib/components/zero";
  import ActivityHeader from "./ActivityHeader.svelte";
  import ActivityRow from "./ActivityRow.svelte";
  import { activityEntryOf } from "./activityEntry";

  interface Props {
    filter: ActivityFilter;
    selectedId: string | null;
    retained: readonly ActivityItemRow[];
    rows: readonly ActivityItemRow[];
    compareRows: (a: ActivityItemRow, b: ActivityItemRow) => number;
    controller?: ZeroVirtualListController<ActivityItemRow>;
    headerActions?: Snippet;
    emptyState: Snippet;
    errorState: Snippet;
    loadingState: Snippet;
    onfilter: (filter: ActivityFilter) => void;
    onpick: (entry: ActivityEntry, event: MouseEvent) => void;
    onkeydown: (event: KeyboardEvent) => void;
  }

  let {
    filter,
    selectedId,
    retained,
    rows,
    compareRows,
    controller = $bindable(),
    headerActions,
    emptyState,
    errorState,
    loadingState,
    onfilter,
    onpick,
    onkeydown,
  }: Props = $props();

  let scroller = $state<HTMLDivElement | null>(null);

  const excludeIds = $derived(retained.map(({ id }) => id));
  const unread = $derived(filter === "unread");

  const startRow = ({ id, lastEventAt }: ActivityItemRow) => ({ id, lastEventAt });

  const estimateRowSize = ({ summary }: ActivityItemRow) =>
    ROW_PITCH_PX +
    (summary ? Math.min(2, Math.ceil(summary.length / SUMMARY_LINE_CHARS)) * SUMMARY_LINE_PX : 0);

  export const focusRow = async (id: string) => {
    const index = rows.findIndex((row) => row.id === id);

    if (index < 0) return;

    controller?.scrollToIndex(index, { align: "auto" });
    await tick();
    scroller
      ?.querySelector<HTMLElement>(`[data-activity-row="${id}"]`)
      ?.focus({ preventScroll: true });
  };

  export const scrollElement = () => scroller;
</script>

<div
  bind:this={scroller}
  class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
  data-activity-list={filter}
>
  <div class="px-2 pb-2 pt-1">
    <div class="px-2.5">
      <ActivityHeader {filter} {onfilter} actions={headerActions} />
    </div>
    <ZeroVirtualListTailed
      bind:controller
      listContextParams={{ unread }}
      getSingleQuery={({ id }) => ({
        query: queries.activity.byId({ id }),
        options: { ttl: ACTIVITY_LIST_TTL },
      })}
      getPageQuery={({ limit, start, dir }) => ({
        query: getActivityListPageQuery({ limit, dir, start, unread, excludeIds }),
        options: { ttl: ACTIVITY_LIST_TTL },
      })}
      toStartRow={startRow}
      getRowKey={({ id }) => id}
      {compareRows}
      tailRows={retained}
      isTailRowRetired={(row) => !retained.some(({ id }) => id === row.id)}
      getScrollElement={() => scroller}
      pageSize={ACTIVITY_PAGE_SIZE}
      itemSize={ROW_PITCH_PX}
      {estimateRowSize}
    >
      {#snippet children(row, index)}
        {@const entry = activityEntryOf(row)}
        <div class="pb-0.5">
          <ActivityRow
            {entry}
            selected={entry.id === selectedId}
            tabbable={entry.id === selectedId || (selectedId === null && index === 0)}
            onselect={(event) => onpick(entry, event)}
            {onkeydown}
          />
        </div>
      {/snippet}
      {#snippet listSkeleton()}
        {@render loadingState()}
      {/snippet}
      {#snippet empty()}
        {@render emptyState()}
      {/snippet}
      {#snippet error()}
        {@render errorState()}
      {/snippet}
    </ZeroVirtualListTailed>
  </div>
</div>
