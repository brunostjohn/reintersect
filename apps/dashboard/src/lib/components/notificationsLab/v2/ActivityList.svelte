<script module lang="ts">
  const ROW_ESTIMATE_PX = 56;

  const OVERSCAN = 6;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ActivityItem, ActivityTab } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { tick } from "svelte";
  import ActivityHeader, {
    ACTIVITY_PANEL_ID,
    activityTabId,
  } from "$lib/components/activity/ActivityHeader.svelte";
  import ActivityListRow from "./ActivityListRow.svelte";

  interface Props {
    rows: ReadonlyArray<ActivityItem>;
    selectedId: string | undefined;
    seenIds: ReadonlyArray<string>;
    tab: ActivityTab;
    pending: number;
    empty: Snippet;
    onshow: (tab: ActivityTab) => void;
    onpick: (item: ActivityItem, event: MouseEvent) => void;
    onkeydown: (event: KeyboardEvent) => void;
  }

  const { rows, selectedId, seenIds, tab, pending, empty, onshow, onpick, onkeydown }: Props =
    $props();

  let scroller = $state<HTMLDivElement>();
  let headerHeight = $state(0);

  const indexById = $derived(new Map(rows.map(({ stack }, index) => [stack.id, index])));

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = rows;
    const scrollMargin = headerHeight;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => ROW_ESTIMATE_PX,
      getItemKey: (index: number) => current[index]?.stack.id ?? index,
      overscan: OVERSCAN,
      paddingEnd: 8,
      scrollMargin,
    };
  });

  const attachments = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (id: string) => {
    const cached = attachments.get(id);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexById.get(id) ?? -1);

    attachments.set(id, attachment);

    return attachment;
  };

  export const focusRow = async (id: string) => {
    const index = indexById.get(id);

    if (index === undefined) return;

    virtualizer.scrollToIndex(index, { align: "auto" });
    await tick();
    scroller
      ?.querySelector<HTMLElement>(`[data-activity-row="${id}"]`)
      ?.focus({ preventScroll: true });
  };

  $effect(() => {
    for (const key of [...attachments.keys()]) {
      if (!indexById.has(key)) attachments.delete(key);
    }
  });
</script>

<div
  bind:this={scroller}
  class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
  data-activity-list=""
>
  <div bind:clientHeight={headerHeight} class="px-[18px] pt-1">
    <ActivityHeader {tab} {pending} {onshow} />
  </div>
  <div role="tabpanel" id={ACTIVITY_PANEL_ID} aria-labelledby={activityTabId(tab)}>
    {#if rows.length === 0}
      {@render empty()}
    {:else}
      <ul
        class="relative mx-2"
        style:height="{virtualizer.totalSize}px"
        aria-label={m.notifications_lab_activity_title()}
      >
        {#each virtualizer.items as item (item.key)}
          {@const entry = rows[item.index]}
          {#if entry !== undefined}
            <li
              class="absolute inset-x-0 pb-0.5"
              style:top="{item.start - headerHeight}px"
              {@attach measureFor(entry.stack.id)}
            >
              <ActivityListRow
                stack={entry.stack}
                selected={entry.stack.id === selectedId}
                seen={seenIds.includes(entry.stack.id)}
                onselect={(event) => onpick(entry, event)}
                {onkeydown}
              />
            </li>
          {/if}
        {/each}
      </ul>
    {/if}
  </div>
</div>
