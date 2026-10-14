<script module lang="ts">
  import type { ActivityLastAction } from "./activityActions.svelte";
  import { m } from "@reintersect/copy/messages";

  const LIVE_DELAY_MS = 250;

  const SEEN_AFTER_MS = 1000;

  const WIDE_MIN_PX = 768;

  const LAST_ACTION_LABELS: Readonly<Record<ActivityLastAction["kind"], () => string>> = {
    done: m.common_actions_done,
    snoozed: m.activity_snoozed,
    dropped: m.dm_extras_promise_dropped,
  };
</script>

<script lang="ts">
  import type { ActivityDoneVia } from "@reintersect/effect/schema";
  import type { ActivityItemRow } from "@reintersect/zero";
  import type { InputModality } from "$lib/composerAutofocus";
  import type { ActivitySelectionOrigin } from "./activitySelection";
  import type { ActivityEntry, ActivityMode, ActivitySnoozeChoice, ActivityTab } from "./types";
  import { cn, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useZeroQuery, type ZeroVirtualListController } from "$lib/components/zero";
  import { activationModality } from "$lib/composerAutofocus";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import ActivityAllDone from "./ActivityAllDone.svelte";
  import ActivityDetail from "./ActivityDetail.svelte";
  import ActivityList from "./ActivityList.svelte";
  import ActivityListSkeleton from "./ActivityListSkeleton.svelte";
  import ActivityPaneLayout from "./ActivityPaneLayout.svelte";
  import ActivityUndoLine from "./ActivityUndoLine.svelte";
  import { useActivityActions } from "./activityActions.svelte";
  import { activityEntryOf, isOwnPromiseItem } from "./activityEntry";
  import {
    readActivityArrival,
    readActivityLocation,
    useActivityLocation,
  } from "./activityLocation.svelte";
  import { useActivityPromise } from "./activityPromise.svelte";
  import { activitySelectionOpened } from "./activitySelection";
  import { ActivityVisit } from "./activityVisit.svelte";

  interface LandOptions {
    readonly id: string | null;
    readonly push?: boolean;
    readonly entry?: ActivityEntry;
  }

  const location = useActivityLocation();
  const actions = useActivityActions();
  const visit = new ActivityVisit();
  const isPhone = new IsPhone();
  const initial = untrack(() => readActivityLocation(page.url));
  const arrival = untrack(readActivityArrival);

  let tab = $state<ActivityTab>(initial.tab);
  const keepSeenSince = Date.now();
  let chosenId = $state<string | null>(initial.item);
  let chosenOrigin = $state<ActivitySelectionOrigin>(arrival);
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

  const wide = $derived(width === 0 ? !isPhone.current : width >= WIDE_MIN_PX);
  const retainedQuery = useZeroQuery(() =>
    visit.ids.length === 0 ? undefined : queries.activity.retained({ ids: visit.ids }),
  );
  const retained = $derived(visit.retained(retainedQuery.current ?? [], tab));
  const rows = $derived(visit.rows(controller?.loadedRows ?? [], retained, tab));
  const autoSelectedId = $derived(wide && subjectKey === null ? (rows[0]?.id ?? null) : null);
  const selectedId = $derived(chosenId ?? autoSelectedId);
  const selectionOrigin = $derived(chosenId === null ? "auto" : chosenOrigin);

  const countQuery = useZeroQuery(() => queries.activity.needsYouCount());
  const pending = $derived(countQuery.current?.length ?? 0);
  const worthQuery = useZeroQuery(() =>
    tab === "needsYou" && controller?.complete === true && rows.length === 0
      ? queries.activity.worthKnowing({ limit: 10, dir: "backward", keepSeenSince })
      : undefined,
  );
  const worthLeft = $derived(worthQuery.current?.length ?? 0);

  const subjectQuery = useZeroQuery(() =>
    subjectKey === null ? undefined : queries.activity.bySubject({ subjectKey }),
  );
  const selectedQuery = useZeroQuery(() =>
    selectedId === null ? undefined : queries.activity.byId({ id: selectedId }),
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
  const selectionOpened = $derived(
    activitySelectionOpened({ origin: selectionOrigin, live: detailMode === "live" }),
  );

  if (initial.from !== null) analytics.capture("activity_opened", { from: initial.from });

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
    location.land({ tab, item: id, entry, push });

  const showTab = (next: ActivityTab) => {
    if (next === tab) return;

    tab = next;
    chosenId = null;
    mode = "live";
    land({ id: null });
  };

  const pick = (entry: ActivityEntry, event: MouseEvent) => {
    const modality = activationModality(event);
    const again = entry.id === selectedId && mode === "live" && showDetail;

    chosenId = entry.id;
    chosenOrigin = "user";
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
    chosenOrigin = "user";
    mode = "preview";
    entryModality = "keyboard";
    land({ id: next.id });
    void list?.focusRow(next.id);
  };

  const commit = () => {
    if (selectedId === null) return;

    chosenId = selectedId;
    chosenOrigin = "user";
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
    chosenOrigin = "auto";
    mode = "preview";
    if (location.pushedItem !== undefined) history.back();
    else land({ id: chosenId });
    pushed = false;
    if (entryModality === "keyboard" && next) void list?.focusRow(next.id);
  };

  const done = (via: ActivityDoneVia) => {
    if (!selected) return;

    const promise = selectedPromise.current;
    const closesPromise =
      isOwnPromiseItem(selected) &&
      (promise === null ? !selectedPromise.settled : promise.state === "open");

    if (closesPromise) actions.promiseDone(selected);
    else actions.done(selected, via);
    leave(selected);
  };

  const drop = () => {
    if (!selected) return;

    actions.promiseDrop(selected);
    leave(selected);
  };

  const snoozeSelected = (choice: ActivitySnoozeChoice) => {
    if (!selected) return;

    actions.snooze(selected, choice);
    leave(selected);
  };

  const undo = () => {
    const id = actions.undo();

    if (id === null) return;

    visit.restore(id);
    controller?.refresh(id, { allowInsert: true });
    chosenId = id;
    chosenOrigin = "auto";
    land({ id });
  };

  const back = () => {
    if (location.pushedItem !== undefined) history.back();
    pushed = false;
    focusSelected();
  };

  const KEYS: Readonly<Record<string, () => void>> = {
    j: () => move(1),
    ArrowDown: () => move(1),
    k: () => move(-1),
    ArrowUp: () => move(-1),
    Enter: commit,
    e: () => done("keyboard"),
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

      tab = row.tier;
      chosenId = row.id;
      chosenOrigin = arrival;
      subjectKey = null;
      land({ id: row.id, entry: activityEntryOf(row) });
    },
  );

  watch(
    () => autoSelectedId,
    (id) => {
      if (chosenId === null && id !== null) {
        chosenId = id;
        chosenOrigin = "auto";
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

    if (row?.id === selectedId) untrack(() => visit.remember(row, tab));
  });

  $effect(() => {
    if (mode !== "preview" || selectedId === null) return;

    const timer = setTimeout(() => (mode = "live"), LIVE_DELAY_MS);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    const entry = selected;

    if (!(entry && showDetail && mode === "live")) return;
    if (!(entry.tier === "worthKnowing" && entry.state === "new")) return;

    const timer = setTimeout(() => actions.seen(entry.id), SEEN_AFTER_MS);

    return () => clearTimeout(timer);
  });
</script>

{#snippet allDone()}
  <ActivityAllDone {tab} worthKnowing={worthLeft} onshow={() => showTab("worthKnowing")} />
{/snippet}

{#snippet listFailed()}
  <p class="px-2.5 py-6 text-[13px] text-muted-foreground" role="alert">
    {m.activity_load_failed()}
  </p>
{/snippet}

{#snippet listLoading()}
  <ActivityListSkeleton />
{/snippet}

{#snippet listEmpty()}
  <div class={cn("flex", wide && "hidden")}>{@render allDone()}</div>
{/snippet}

{#snippet listColumn()}
  <ActivityList
    bind:this={list}
    bind:controller
    {tab}
    {keepSeenSince}
    {pending}
    {selectedId}
    {retained}
    {rows}
    compareRows={(a, b) => visit.compare(a, b, tab)}
    emptyState={listEmpty}
    errorState={listFailed}
    loadingState={listLoading}
    onshow={showTab}
    onpick={pick}
    {onkeydown}
  />
  {#if actions.last}
    {#key actions.last.id}
      <ActivityUndoLine
        label={LAST_ACTION_LABELS[actions.last.kind]()}
        title={actions.last.title}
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
    {#if selected}
      <ActivityDetail
        entry={selected}
        mode={detailMode}
        opened={selectionOpened}
        {entryModality}
        {focusRequest}
        ondone={() => done("button")}
        ondrop={drop}
        onsnooze={snoozeSelected}
        onback={back}
        onescape={focusSelected}
      />
    {:else if selectedMissing}
      <p class="m-auto px-6 text-center text-[13px] text-muted-foreground" role="status">
        {m.activity_item_missing()}
      </p>
    {:else if controller?.complete && rows.length === 0}
      {@render allDone()}
    {/if}
  </section>
{/snippet}

<div
  class="@container/activity flex h-full min-h-0 w-full bg-background"
  bind:clientWidth={width}
  data-activity=""
>
  <ActivityPaneLayout
    {width}
    {wide}
    listHidden={pushed && !wide}
    detailShown={showDetail}
    list={listColumn}
    detail={detailColumn}
  />
</div>
