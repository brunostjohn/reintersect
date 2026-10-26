<script module lang="ts">
  import type { ActivityLastAction } from "./activityActions.svelte";
  import { m } from "@reintersect/copy/messages";

  const LIVE_DELAY_MS = 250;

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
  import type { InputModality } from "$lib/composerAutofocus";
  import type {
    ActivityEntry,
    ActivityFilter,
    ActivityMode,
    ActivityRowActions,
    ActivitySnoozeChoice,
  } from "./types";
  import CloudOff from "@lucide/svelte/icons/cloud-off";
  import Ghost from "@lucide/svelte/icons/ghost";
  import { Button, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useZeroQuery, type ZeroVirtualListController } from "$lib/components/zero";
  import { activationModality } from "$lib/composerAutofocus";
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
  import { activityEntryOf, isOwnPromiseItem } from "./activityEntry";
  import { showsLiveSource } from "./activityHref";
  import { readActivityLocation, useActivityLocation } from "./activityLocation.svelte";
  import { useActivityPromise } from "./activityPromise.svelte";
  import { ActivityVisit } from "./activityVisit.svelte";

  interface LandOptions {
    readonly id: string | null;
    readonly push?: boolean;
    readonly entry?: ActivityEntry;
  }

  const location = useActivityLocation();
  const actions = useActivityActions();
  const visit = new ActivityVisit<ActivityItemRow>();
  const isPhone = new IsPhone();
  const initial = untrack(() => readActivityLocation(page.url));

  let filter = $state<ActivityFilter>(initial.filter);
  let chosenId = $state<string | null>(initial.item);
  let autoChosenId = $state<string | null>(null);
  let subjectKey = $state<string | null>(initial.subject);
  let mode = $state<ActivityMode>("live");
  let pushed = $state(initial.item !== null || initial.subject !== null);
  let entryModality = $state<InputModality>(
    initial.item === null && initial.subject === null ? "keyboard" : "pointer",
  );
  let focusRequest = $state(0);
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
  let staleRows = $state.raw<readonly ActivityItemRow[] | null>(null);
  let autoSelectHeld = $state(false);

  const listFresh = $derived(staleRows === null || controller?.loadedRows !== staleRows);
  const autoSelectedId = $derived(
    wide && subjectKey === null && listFresh && !autoSelectHeld ? (rows[0]?.id ?? null) : null,
  );
  const selectedId = $derived(chosenId ?? autoSelectedId);

  const unreadQuery = useZeroQuery(() => queries.activity.unreadCount());
  const bulkQuery = useZeroQuery(() => {
    const bulkId = actions.last?.bulkId ?? null;

    return bulkId === null ? undefined : queries.activity.bulkAction({ id: bulkId });
  });
  const lastTitle = $derived.by(() => {
    const { last } = actions;
    const bulk = bulkQuery.current;

    if (last === null || last.bulkId === null) return last?.title ?? "";
    if (bulk === undefined || bulk.id !== last.bulkId) return "";

    return bulk.skipped > 0
      ? m.activity_bulk_count_kept({ count: bulk.affected, kept: bulk.skipped })
      : m.activity_bulk_count({ count: bulk.affected });
  });

  let bulkRemoved: { ids: readonly string[]; kept: ReadonlyMap<string, number> } = $state.raw({
    ids: [],
    kept: new Map(),
  });

  const subjectQuery = useZeroQuery(() =>
    subjectKey === null ? undefined : queries.activity.rowBySubject({ subjectKey }),
  );
  const selectedQuery = useZeroQuery(() =>
    selectedId === null ? undefined : queries.activity.row({ id: selectedId }),
  );
  const selected = $derived(
    selectedQuery.current?.id === selectedId && selectedQuery.current !== undefined
      ? activityEntryOf(selectedQuery.current)
      : undefined,
  );
  const selectedMissing = $derived(
    selectedId !== null && selectedQuery.complete && selectedQuery.current === undefined,
  );
  const selectedPromise = useActivityPromise(() => selected);
  const showDetail = $derived(wide || pushed);
  const detailMode = $derived(location.landed(selectedId) ? mode : "preview");
  const displayed = $derived(showDetail && detailMode === "live");
  const neighbours = $derived.by(() => {
    if (!displayed || entryModality !== "keyboard") return [];

    const index = rows.findIndex((row) => row.id === selectedId);

    return index === -1
      ? []
      : [rows[index + 1], rows[index - 1]].flatMap((row) => (row ? [activityEntryOf(row)] : []));
  });

  const opening = { id: null as string | null };
  const linkFocus = { id: initial.item, focus: initial.focus };

  if (initial.from !== null) {
    analytics.capture("activity_opened", { from: initial.from });
    location.forgetSource();
  }

  useAppStartupReady(
    () =>
      controller?.error !== undefined ||
      (controller !== undefined &&
        !controller.openingPending &&
        (controller.total > 0 || controller.complete)),
    "activity",
  );

  const focusSelected = () => {
    if (selectedId !== null) void list?.focusRow(selectedId);
  };

  const entryOf = (id: string | null) => {
    const row = rows.find((candidate) => candidate.id === id);

    if (row) return activityEntryOf(row);

    return selected?.id === id ? selected : undefined;
  };

  const land = ({ id, push = false, entry = entryOf(id) }: LandOptions) =>
    location.land({
      filter,
      item: id,
      entry,
      push,
      focus: id !== null && id === linkFocus.id ? linkFocus.focus : null,
    });

  const showFilter = (next: ActivityFilter) => {
    if (next === filter) return;

    filter = next;
    visit.forget();
    staleRows = controller?.loadedRows ?? null;
    autoSelectHeld = false;
    chosenId = null;
    mode = "live";
    land({ id: null });
  };

  const pick = (entry: ActivityEntry, event: MouseEvent) => {
    const modality = activationModality(event);
    const again = entry.id === selectedId && mode === "live" && showDetail;

    chosenId = entry.id;
    autoChosenId = null;
    mode = "live";
    entryModality = modality;
    if (again && modality === "pointer") focusRequest += 1;
    if (again) return;
    if (wide) {
      land({ id: entry.id, entry });
      return;
    }

    pushed = true;
    land({ id: entry.id, entry, push: true });
  };

  const indexOfSelected = () => rows.findIndex((row) => row.id === selectedId);

  const move = (step: number) => {
    const index = indexOfSelected();
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + step))];

    if (!next || next.id === selectedId) return;

    chosenId = next.id;
    autoChosenId = null;
    mode = "preview";
    entryModality = "keyboard";
    land({ id: next.id });
    void list?.focusRow(next.id);
  };

  const commit = () => {
    if (selectedId === null) return;

    chosenId = selectedId;
    autoChosenId = null;
    mode = "live";
    entryModality = "keyboard";
    if (wide) return;

    pushed = true;
    land({ id: selectedId, push: true });
  };

  const leave = (entry: ActivityEntry) => {
    const index = indexOfSelected();
    const next = rows[index + 1] ?? rows[index - 1];

    visit.dismiss(entry.id);
    controller?.remove([entry.id]);
    chosenId = next?.id ?? null;
    mode = "preview";
    if (location.pushedItem !== undefined) history.back();
    else land({ id: chosenId });
    pushed = false;
    if (entryModality === "keyboard" && next) void list?.focusRow(next.id);
  };

  const remove = () => {
    if (!selected || selected.deleted) return;

    actions.remove(selected);
    leave(selected);
  };

  const markUnread = () => {
    if (selected) actions.markUnread(selected);
  };

  const promiseDone = () => {
    const promise = selectedPromise.current;
    const closes =
      selected !== undefined &&
      isOwnPromiseItem(selected) &&
      (promise === null ? !selectedPromise.settled : promise.state === "open");

    if (selected && closes) actions.promiseDone(selected);
  };

  const promiseDrop = () => {
    if (selected) actions.promiseDrop(selected);
  };

  const snoozeSelected = (choice: ActivitySnoozeChoice) => {
    if (!selected || selected.deleted) return;

    actions.snooze(selected, choice);
    leave(selected);
  };

  let quietUndo = $state<string | null>(null);

  const dropRow = (entry: ActivityEntry) => {
    if (entry.id === selectedId) {
      quietUndo = null;
      leave(entry);
      return;
    }

    visit.dismiss(entry.id);
    controller?.remove([entry.id]);
    quietUndo = entry.id;
  };

  const rowActions: ActivityRowActions = {
    onmarkread: (entry) => actions.open(entry),
    onmarkunread: (entry) => actions.markUnread(entry),
    onsnooze: (entry, choice) => {
      if (entry.deleted) return;

      actions.snooze(entry, choice);
      dropRow(entry);
    },
    ondelete: (entry) => {
      if (entry.deleted) return;

      actions.remove(entry);
      dropRow(entry);
    },
  };

  const undo = () => {
    const last = actions.undo();

    if (last?.kind === "deletedAllRead") {
      visit.restoreAll(bulkRemoved.kept);
      for (const id of bulkRemoved.ids) controller?.refresh(id, { allowInsert: true });
      bulkRemoved = { ids: [], kept: new Map() };
    }
    if (last === null || !last.leaves) return;

    visit.restore(last.id);
    controller?.refresh(last.id, { allowInsert: true });
    if (last.id === quietUndo) {
      quietUndo = null;
      return;
    }

    chosenId = last.id;
    autoChosenId = null;
    land({ id: last.id });
  };

  const markAllRead = () => actions.markAllRead();

  const deleteAllRead = () => {
    const removed = rows.filter((row) => !(row.unread || row.hasOpenRequest)).map(({ id }) => id);

    actions.deleteAllRead();
    bulkRemoved = { ids: removed, kept: visit.dismissAll(removed) };
    controller?.remove(removed);
    if (selectedId !== null && removed.includes(selectedId)) {
      autoSelectHeld = true;
      chosenId = null;
      land({ id: null });
    }
  };

  const showNew = () => {
    visit.release();
    void list?.scrollToTop();
  };

  const back = () => {
    if (location.pushedItem !== undefined) history.back();
    else land({ id: null });
    pushed = false;
    focusSelected();
  };

  const KEYS: Readonly<Record<string, () => void>> = {
    j: () => move(1),
    ArrowDown: () => move(1),
    k: () => move(-1),
    ArrowUp: () => move(-1),
    Enter: commit,
    e: remove,
    u: markUnread,
  };

  const onkeydown = (event: KeyboardEvent) => {
    const action = KEYS[event.key];

    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;

    event.preventDefault();
    action();
  };

  watch(
    () => [subjectQuery.current, subjectQuery.complete] as const,
    ([row, complete]) => {
      if (subjectKey === null) return;
      if (row === undefined) {
        if (complete) subjectKey = null;
        return;
      }

      chosenId = row.id;
      subjectKey = null;
      linkFocus.id = row.id;
      land({ id: row.id, entry: activityEntryOf(row) });
    },
  );

  watch(
    () => autoSelectedId,
    (id) => {
      if (chosenId === null && id !== null) {
        chosenId = id;
        autoChosenId = id;
        land({ id });
      }
    },
  );

  watch(
    () => location.pushedItem,
    (item) => {
      if (item === undefined) pushed = false;
    },
    { lazy: true },
  );

  $effect(() => {
    const row = selectedQuery.current;

    if (row?.id === selectedId && filter === "unread") untrack(() => visit.remember(row));
  });

  $effect(() => {
    const live = (controller?.loadedRows ?? []).map((row) => ({ ...row }));
    const top = atTop;

    untrack(() => visit.observe(live, top));
  });

  $effect(() => {
    if (mode !== "preview" || selectedId === null) return;

    const timer = setTimeout(() => (mode = "live"), LIVE_DELAY_MS);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    const entry = selected;
    const opens =
      displayed && entry !== undefined && (entry.id !== autoChosenId || showsLiveSource(entry));

    if (!opens) opening.id = null;
    if (!(entry && opens) || opening.id === entry.id) return;

    opening.id = entry.id;
    untrack(() => actions.open(entry));
  });
</script>

{#snippet allDone()}
  <ActivityAllDone {filter} onshowall={() => showFilter("all")} />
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
    onmarkallread={markAllRead}
    ondeleteallread={deleteAllRead}
  />
{/snippet}

{#snippet listColumn()}
  <ActivityList
    bind:this={list}
    bind:controller
    bind:atTop
    waiting={visit.waitingIn(rows)}
    onshownew={showNew}
    {filter}
    {selectedId}
    {retained}
    {rows}
    compareRows={(a, b) => visit.compare(a, b)}
    emptyState={listEmpty}
    errorState={listFailed}
    loadingState={listLoading}
    onfilter={showFilter}
    headerActions={bulkMenu}
    onpick={pick}
    {onkeydown}
    {rowActions}
  />
  {#if actions.last}
    {#key actions.last.id}
      <ActivityUndoLine
        label={LAST_ACTION_LABELS[actions.last.kind]()}
        title={lastTitle}
        onundo={undo}
      />
    {/key}
  {/if}
{/snippet}

{#snippet detailColumn()}
  <section
    class="flex min-h-0 min-w-0 flex-1 flex-col"
    aria-label={selected?.title ?? m.activity_title()}
  >
    {#if selected?.deleted}
      <p
        class="shrink-0 border-b border-border/70 px-4 py-2 text-xs text-muted-foreground"
        role="status"
        data-activity-removed=""
      >
        {m.activity_removed_note()}
      </p>
    {/if}
    {#if selected}
      <ActivityDetail
        entry={selected}
        mode={detailMode}
        opened={displayed}
        {entryModality}
        {focusRequest}
        onmarkunread={markUnread}
        ondelete={remove}
        onpromisedone={promiseDone}
        onpromisedrop={promiseDrop}
        onsnooze={snoozeSelected}
        onback={back}
        onescape={focusSelected}
      />
    {:else if selectedMissing}
      <ActivityPaneState icon={Ghost} title={m.activity_item_missing()} />
    {/if}
    {#each neighbours as neighbour (neighbour.id)}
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
    listHidden={pushed && !wide}
    detailShown={showDetail}
    list={listColumn}
    detail={detailColumn}
  />
</div>
