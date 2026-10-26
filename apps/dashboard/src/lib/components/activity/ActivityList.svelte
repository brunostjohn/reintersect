<script module lang="ts">
  const ROW_PITCH_PX = 56;

  const SUMMARY_LINE_PX = 16;

  const SUMMARY_LINE_CHARS = 64;

  const ACTIVITY_LIST_TTL = "1m";

  const TOP_SLOP_PX = 8;
</script>

<script lang="ts">
  import type { ActivityItemRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ActivityEntry, ActivityFilter, ActivityRowActions } from "./types";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { m } from "@reintersect/copy/messages";
  import { ACTIVITY_PAGE_SIZE, getActivityListPageQuery, queries } from "@reintersect/zero";
  import { tick } from "svelte";
  import { type ZeroVirtualListController, ZeroVirtualListTailed } from "$lib/components/zero";
  import ActivityHeader from "./ActivityHeader.svelte";
  import ActivityRow from "./ActivityRow.svelte";
  import ActivityRowMenu from "./ActivityRowMenu.svelte";
  import { activityEntryOf } from "./activityEntry";

  type HeldRow = ActivityItemRow & { readonly heldKey?: string };

  interface Props {
    filter: ActivityFilter;
    selectedId: string | null;
    retained: readonly ActivityItemRow[];
    rows: readonly ActivityItemRow[];
    compareRows: (a: ActivityItemRow, b: ActivityItemRow) => number;
    controller?: ZeroVirtualListController<HeldRow>;
    atTop?: boolean;
    waiting: number;
    headerActions?: Snippet;
    emptyState: Snippet;
    errorState: Snippet<[() => void]>;
    loadingState: Snippet;
    onfilter: (filter: ActivityFilter) => void;
    onshownew: () => void;
    onpick: (entry: ActivityEntry, event: MouseEvent) => void;
    onkeydown: (event: KeyboardEvent) => void;
    rowActions: ActivityRowActions;
  }

  let {
    filter,
    selectedId,
    retained,
    rows,
    compareRows,
    controller = $bindable(),
    atTop = $bindable(true),
    waiting,
    headerActions,
    emptyState,
    errorState,
    loadingState,
    onfilter,
    onshownew,
    onpick,
    onkeydown,
    rowActions,
  }: Props = $props();

  let scroller = $state<HTMLDivElement | null>(null);

  const unread = $derived(filter === "unread");
  const heldIds = $derived(new Set(retained.map(({ id }) => id)));
  const tail = $derived(retained.map((row): HeldRow => ({ ...row, heldKey: `held:${row.id}` })));

  const rowKey = (row: HeldRow) => row.heldKey ?? row.id;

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

  export const scrollToTop = async () => {
    atTop = true;
    await tick();
    scroller?.scrollTo({ top: 0 });
  };

  const onscroll = () => {
    atTop = (scroller?.scrollTop ?? 0) <= TOP_SLOP_PX;
  };
</script>

<div
  bind:this={scroller}
  class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
  data-activity-list={filter}
  {onscroll}
>
  {#if waiting > 0 && !atTop}
    <div class="pointer-events-none sticky top-2 z-10 flex h-0 justify-center">
      <button
        type="button"
        class="pointer-events-auto flex h-7 items-center gap-1 rounded-full border border-border/70 bg-background px-3 text-xs font-medium text-foreground shadow-md transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-activity-new=""
        onclick={onshownew}
      >
        <ArrowUp class="size-3.5" aria-hidden="true" />
        {m.common_labels_new_activity()}
      </button>
    </div>
  {/if}
  <div class="px-2 pb-2 pt-1">
    <div class="px-2.5">
      <ActivityHeader {filter} {onfilter} actions={headerActions} />
    </div>
    <ZeroVirtualListTailed
      bind:controller
      listContextParams={{ unread }}
      getSingleQuery={({ id }) => ({
        query: queries.activity.row({ id }),
        options: { ttl: ACTIVITY_LIST_TTL },
      })}
      getPageQuery={({ limit, start, dir }) => ({
        query: getActivityListPageQuery({ limit, dir, start, unread }),
        options: { ttl: ACTIVITY_LIST_TTL },
      })}
      toStartRow={startRow}
      getRowKey={rowKey}
      {compareRows}
      tailRows={tail}
      hiddenRowKeys={heldIds}
      isTailRowRetired={(row) => !heldIds.has(row.id)}
      getScrollElement={() => scroller}
      pageSize={ACTIVITY_PAGE_SIZE}
      itemSize={ROW_PITCH_PX}
      {estimateRowSize}
    >
      {#snippet children(row, index)}
        {@const entry = activityEntryOf(row)}
        <div class="pb-0.5">
          <ActivityRowMenu {entry} {...rowActions}>
            {#snippet row(menuProps)}
              <ActivityRow
                {entry}
                {menuProps}
                selected={entry.id === selectedId}
                tabbable={entry.id === selectedId || (selectedId === null && index === 0)}
                onselect={(event) => onpick(entry, event)}
                {onkeydown}
              />
            {/snippet}
          </ActivityRowMenu>
        </div>
      {/snippet}
      {#snippet listSkeleton()}
        {@render loadingState()}
      {/snippet}
      {#snippet empty()}
        {@render emptyState()}
      {/snippet}
      {#snippet error(details)}
        {@render errorState(details.retry)}
      {/snippet}
    </ZeroVirtualListTailed>
  </div>
</div>
