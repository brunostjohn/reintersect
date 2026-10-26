<script module lang="ts">
  import type { ActivityLastAction } from "./activityActions.svelte";
  import { m } from "@reintersect/copy/messages";

  const WIDE_MIN_PX = 768;

  const LAST_ACTION_LABELS: Readonly<Record<ActivityLastAction["kind"], () => string>> = {
    deleted: m.activity_deleted,
    snoozed: m.activity_snoozed,
    done: m.common_actions_done,
    dropped: m.dm_extras_promise_dropped,
    markedAllRead: m.activity_marked_all_read,
    deletedAllRead: m.activity_deleted_all_read,
  };
</script>

<script lang="ts">
  import type { ActivityItemRow } from "@reintersect/zero";
  import type { ActivityRowActions, ActivitySnoozeChoice } from "./types";
  import CloudOff from "@lucide/svelte/icons/cloud-off";
  import Ghost from "@lucide/svelte/icons/ghost";
  import Inbox from "@lucide/svelte/icons/inbox";
  import { Button, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { useZeroQuery, type ZeroVirtualListController } from "$lib/components/zero";
  import ActivityEntryPrefetch from "$lib/prefetches/ActivityEntryPrefetch.svelte";
  import ActivityUnreadPrefetch from "$lib/prefetches/ActivityUnreadPrefetch.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import ActivityAllDone from "./ActivityAllDone.svelte";
  import ActivityBulkMenu from "./ActivityBulkMenu.svelte";
  import ActivityDetail from "./ActivityDetail.svelte";
  import ActivityList from "./ActivityList.svelte";
  import ActivityListSkeleton from "./ActivityListSkeleton.svelte";
  import ActivityPaneLayout from "./ActivityPaneLayout.svelte";
  import ActivityPaneState from "./ActivityPaneState.svelte";
  import ActivityUndoLine from "./ActivityUndoLine.svelte";
  import { useActivityActions } from "./activityActions.svelte";
  import { isOwnPromiseItem } from "./activityEntry";
  import { activityKeydown } from "./activityKeys";
  import { useActivitySelection } from "./activitySelection.svelte";
  import { useActivityUndo } from "./activityUndo.svelte";
  import { ActivityVisit } from "./activityVisit.svelte";

  const actions = useActivityActions();
  const visit = new ActivityVisit<ActivityItemRow>();
  const isPhone = new IsPhone();

  let width = $state(0);
  let list = $state<ReturnType<typeof ActivityList>>();
  let controller = $state.raw<ZeroVirtualListController<ActivityItemRow>>();
  let atTop = $state(true);

  const wide = $derived(width === 0 ? !isPhone.current : width >= WIDE_MIN_PX);
  const retainedQuery = useZeroQuery(() =>
    visit.ids.length === 0 ? undefined : queries.activity.retained({ ids: visit.ids }),
  );
  const retained = $derived(visit.retained(retainedQuery.current ?? []));
  const rows = $derived(visit.rows(controller?.loadedRows ?? [], retained));
  const unreadQuery = useZeroQuery(() => queries.activity.unreadCount());

  const selection = useActivitySelection({
    visit,
    actions,
    rows: () => rows,
    wide: () => wide,
    controller: () => controller,
    list: () => list,
  });
  const undo = useActivityUndo({
    visit,
    actions,
    selection,
    rows: () => rows,
    controller: () => controller,
  });

  useAppStartupReady(
    () =>
      controller?.error !== undefined ||
      (controller !== undefined &&
        !controller.openingPending &&
        (controller.total > 0 || controller.complete)),
    "activity",
  );

  const remove = () => {
    const { selected } = selection;

    if (!selected || selected.deleted) return;

    actions.remove(selected);
    selection.leave(selected);
  };

  const markUnread = () => {
    if (selection.selected) actions.markUnread(selection.selected);
  };

  const promiseDone = () => {
    const { selected } = selection;
    const promise = selection.promise.current;
    const closes =
      selected !== undefined &&
      isOwnPromiseItem(selected) &&
      (promise === null ? !selection.promise.settled : promise.state === "open");

    if (selected && closes) actions.promiseDone(selected);
  };

  const promiseDrop = () => {
    if (selection.selected) actions.promiseDrop(selection.selected);
  };

  const snoozeSelected = (choice: ActivitySnoozeChoice) => {
    const { selected } = selection;

    if (!selected || selected.deleted) return;

    actions.snooze(selected, choice);
    selection.leave(selected);
  };

  const rowActions: ActivityRowActions = {
    onmarkread: (entry) => actions.open(entry),
    onmarkunread: (entry) => actions.markUnread(entry),
    onsnooze: (entry, choice) => {
      if (entry.deleted) return;

      actions.snooze(entry, choice);
      undo.dropRow(entry);
    },
    ondelete: (entry) => {
      if (entry.deleted) return;

      actions.remove(entry);
      undo.dropRow(entry);
    },
  };

  const showNew = () => {
    visit.release();
    void list?.scrollToTop();
  };

  const onkeydown = activityKeydown({
    move: (step) => selection.move(step),
    commit: () => selection.commit(),
    remove,
    markUnread,
  });

  $effect(() => {
    const live = (controller?.loadedRows ?? []).map((row) => ({ ...row }));
    const top = atTop;

    untrack(() => visit.observe(live, top));
  });
</script>

{#snippet allDone()}
  <ActivityAllDone filter={selection.filter} onshowall={() => selection.showFilter("all")} />
{/snippet}

{#snippet listFailed(retry: () => void)}
  <ActivityPaneState icon={CloudOff} title={m.activity_load_failed()} role="alert">
    {#snippet action()}
      <Button variant="outline" size="sm" class="h-8 px-3 text-[13px]" onclick={retry}>
        {m.common_actions_try_again()}
      </Button>
    {/snippet}
  </ActivityPaneState>
{/snippet}

{#snippet listLoading()}
  <ActivityListSkeleton />
{/snippet}

{#snippet listEmpty()}
  <div class="flex min-h-[60vh]">{@render allDone()}</div>
{/snippet}

{#snippet bulkMenu()}
  <ActivityBulkMenu
    canMarkAllRead={(unreadQuery.current?.length ?? 0) > 0}
    canDeleteAllRead={rows.some((row) => !(row.unread || row.hasOpenRequest))}
    onmarkallread={() => actions.markAllRead()}
    ondeleteallread={() => undo.deleteAllRead()}
  />
{/snippet}

{#snippet listColumn()}
  <ActivityList
    bind:this={list}
    bind:controller
    bind:atTop
    waiting={visit.waitingIn(rows)}
    onshownew={showNew}
    filter={selection.filter}
    selectedId={selection.selectedId}
    {retained}
    {rows}
    compareRows={(a, b) => visit.compare(a, b)}
    emptyState={listEmpty}
    errorState={listFailed}
    loadingState={listLoading}
    onfilter={(next) => selection.showFilter(next)}
    headerActions={bulkMenu}
    onpick={(entry, event) => selection.pick(entry, event)}
    {onkeydown}
    {rowActions}
  />
  {#if actions.last}
    {#key actions.last.id}
      <ActivityUndoLine
        label={LAST_ACTION_LABELS[actions.last.kind]()}
        title={undo.lastTitle}
        onundo={() => undo.undo()}
      />
    {/key}
  {/if}
{/snippet}

{#snippet detailColumn()}
  <section
    class="flex min-h-0 min-w-0 flex-1 flex-col"
    aria-label={selection.selected?.title ?? m.activity_title()}
  >
    {#if selection.selected?.deleted}
      <p
        class="shrink-0 border-b border-border/70 px-4 py-2 text-xs text-muted-foreground"
        role="status"
        data-activity-removed=""
      >
        {m.activity_removed_note()}
      </p>
    {/if}
    {#if selection.selected}
      <ActivityDetail
        entry={selection.selected}
        mode={selection.detailMode}
        {wide}
        opened={selection.displayed}
        entryModality={selection.entryModality}
        focusRequest={selection.focusRequest}
        onmarkunread={markUnread}
        ondelete={remove}
        onpromisedone={promiseDone}
        onpromisedrop={promiseDrop}
        onsnooze={snoozeSelected}
        onback={() => selection.back()}
        onescape={() => selection.focusSelected()}
      />
    {:else if selection.selectedMissing}
      <ActivityPaneState icon={Ghost} title={m.activity_item_missing()} />
    {:else if wide && selection.autoSelectHeld && selection.selectedId === null}
      <ActivityPaneState icon={Inbox} title={m.activity_pick_item()} />
    {/if}
    {#each selection.neighbours as neighbour (neighbour.id)}
      <ActivityEntryPrefetch entry={neighbour} />
    {/each}
  </section>
{/snippet}

<div
  class="@container/activity flex h-full min-h-0 w-full bg-background"
  bind:clientWidth={width}
  data-activity=""
>
  <ActivityUnreadPrefetch {rows} />
  <ActivityPaneLayout
    {width}
    {wide}
    listHidden={selection.pushed && !wide}
    detailShown={selection.showDetail}
    list={listColumn}
    detail={detailColumn}
  />
</div>
