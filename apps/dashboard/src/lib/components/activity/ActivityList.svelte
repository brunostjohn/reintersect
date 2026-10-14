<script module lang="ts">
  const ROW_PITCH_PX = 56;

  const ACTIVITY_LIST_TTL = "1m";
</script>

<script lang="ts">
  import type { ActivityItemRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ActivityEntry, ActivityTab } from "./types";
  import { ACTIVITY_PAGE_SIZE, getActivityNeedsYouPageQuery, queries } from "@reintersect/zero";
  import { tick } from "svelte";
  import { type ZeroVirtualListController, ZeroVirtualListTailed } from "$lib/components/zero";
  import ActivityHeader, { ACTIVITY_PANEL_ID, activityTabId } from "./ActivityHeader.svelte";
  import ActivityRow from "./ActivityRow.svelte";
  import { activityEntryOf } from "./activityEntry";

  interface Props {
    tab: ActivityTab;
    keepSeenSince: number;
    pending: number;
    selectedId: string | null;
    retained: readonly ActivityItemRow[];
    rows: readonly ActivityItemRow[];
    compareRows: (a: ActivityItemRow, b: ActivityItemRow) => number;
    controller?: ZeroVirtualListController<ActivityItemRow>;
    emptyState: Snippet;
    errorState: Snippet;
    loadingState: Snippet;
    onshow: (tab: ActivityTab) => void;
    onpick: (entry: ActivityEntry, event: MouseEvent) => void;
    onkeydown: (event: KeyboardEvent) => void;
  }

  let {
    tab,
    keepSeenSince,
    pending,
    selectedId,
    retained,
    rows,
    compareRows,
    controller = $bindable(),
    emptyState,
    errorState,
    loadingState,
    onshow,
    onpick,
    onkeydown,
  }: Props = $props();

  let scroller = $state<HTMLDivElement | null>(null);

  const excludeIds = $derived(retained.map(({ id }) => id));

  const needsYouStart = ({ id, urgency, reasonAt }: ActivityItemRow) => ({ id, urgency, reasonAt });
  const worthKnowingStart = ({ id, lastEventAt }: ActivityItemRow) => ({ id, lastEventAt });

  export const focusRow = async (id: string) => {
    const index = rows.findIndex((row) => row.id === id);

    if (index < 0) return;

    controller?.scrollToIndex(index, { align: "auto" });
    await tick();
    scroller
      ?.querySelector<HTMLElement>(`[data-activity-row="${id}"]`)
      ?.focus({ preventScroll: true });
  };
</script>

{#snippet activityRow(row: ActivityItemRow, index: number)}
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

<div
  bind:this={scroller}
  class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
  data-activity-list={tab}
>
  <div class="px-2 pb-2 pt-1">
    <div class="px-2.5">
      <ActivityHeader {tab} {pending} {onshow} />
    </div>
    <div role="tabpanel" id={ACTIVITY_PANEL_ID} aria-labelledby={activityTabId(tab)}>
      {#if tab === "needsYou"}
        <ZeroVirtualListTailed
          bind:controller
          listContextParams={{ tab }}
          getSingleQuery={({ id }) => ({
            query: queries.activity.byId({ id }),
            options: { ttl: ACTIVITY_LIST_TTL },
          })}
          getPageQuery={({ limit, start, dir }) => ({
            query: getActivityNeedsYouPageQuery({ limit, dir, start, excludeIds }),
            options: { ttl: ACTIVITY_LIST_TTL },
          })}
          toStartRow={needsYouStart}
          getRowKey={({ id }) => id}
          {compareRows}
          tailRows={retained}
          isTailRowRetired={(row) => !retained.some(({ id }) => id === row.id)}
          getScrollElement={() => scroller}
          pageSize={ACTIVITY_PAGE_SIZE}
          itemSize={ROW_PITCH_PX}
        >
          {#snippet children(row, index)}
            {@render activityRow(row, index)}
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
      {:else}
        <ZeroVirtualListTailed
          bind:controller
          listContextParams={{ tab, keepSeenSince }}
          getSingleQuery={({ id }) => ({
            query: queries.activity.byId({ id }),
            options: { ttl: ACTIVITY_LIST_TTL },
          })}
          getPageQuery={({ limit, start, dir }) => ({
            query: queries.activity.worthKnowing({ limit, dir, start, keepSeenSince, excludeIds }),
            options: { ttl: ACTIVITY_LIST_TTL },
          })}
          toStartRow={worthKnowingStart}
          getRowKey={({ id }) => id}
          {compareRows}
          tailRows={retained}
          isTailRowRetired={(row) => !retained.some(({ id }) => id === row.id)}
          getScrollElement={() => scroller}
          pageSize={ACTIVITY_PAGE_SIZE}
          itemSize={ROW_PITCH_PX}
        >
          {#snippet children(row, index)}
            {@render activityRow(row, index)}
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
      {/if}
    </div>
  </div>
</div>
