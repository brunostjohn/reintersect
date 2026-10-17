<script lang="ts">
  import type { InputModality } from "$lib/composerAutofocus";
  import type { ActivityFocus, ActivityItem, ActivityMode, ActivityTab, LabStatus } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { onMount, untrack } from "svelte";
  import ActivityHeader, {
    ACTIVITY_PANEL_ID,
    activityTabId,
  } from "$lib/components/activity/ActivityHeader.svelte";
  import LabError from "$lib/components/notificationsLab/LabError.svelte";
  import StackSkeleton from "$lib/components/notificationsLab/StackSkeleton.svelte";
  import { activationModality } from "$lib/composerAutofocus";
  import ActivityAllDone from "./ActivityAllDone.svelte";
  import ActivityDetail from "./ActivityDetail.svelte";
  import ActivityList from "./ActivityList.svelte";
  import ActivityUndoLine from "./ActivityUndoLine.svelte";

  interface Props {
    status: LabStatus;
    needsYou: ReadonlyArray<ActivityItem>;
    worthKnowing: ReadonlyArray<ActivityItem>;
    initialTab?: ActivityTab;
    initialSelectedId?: string;
    initialMode?: ActivityMode;
    initialPushed?: boolean;
    initialFocus?: ActivityFocus;
  }

  const {
    status,
    needsYou,
    worthKnowing,
    initialTab = "needsYou",
    initialSelectedId,
    initialMode = "live",
    initialPushed = false,
    initialFocus,
  }: Props = $props();

  const LIVE_DELAY_MS = 250;
  const SEEN_AFTER_MS = 1000;
  const NARROW_HIDDEN = "[@container_activity_(max-width:47.99rem)]:hidden";
  const WIDE_HIDDEN = "[@container_activity_(min-width:48rem)]:hidden";

  interface LastAction {
    readonly id: string;
    readonly title: string;
    readonly label: string;
  }

  const listFor = (which: ActivityTab) => (which === "needsYou" ? needsYou : worthKnowing);
  const idsOf = (items: ReadonlyArray<ActivityItem>) => items.map(({ stack }) => stack.id);

  let tab = $state<ActivityTab>(untrack(() => initialTab));
  let snapshot = $state<ReadonlyArray<string>>(untrack(() => idsOf(listFor(initialTab))));
  let selectedId = $state<string | null>(untrack(() => initialSelectedId ?? null));
  let mode = $state<ActivityMode>(untrack(() => initialMode));
  let pushed = $state(untrack(() => initialPushed));
  let entry = $state<InputModality>(
    untrack(() => (initialFocus === "reply" ? "pointer" : "keyboard")),
  );
  let focusRequest = $state(0);
  let doneIds = $state<ReadonlyArray<string>>([]);
  let seenIds = $state<ReadonlyArray<string>>([]);
  let lastAction = $state<LastAction | null>(null);
  let list = $state<ReturnType<typeof ActivityList>>();

  const all = $derived([...needsYou, ...worthKnowing]);
  const rows = $derived.by(() => {
    const fresh = listFor(tab).filter(({ stack }) => !snapshot.includes(stack.id));
    const kept = Array.filterMap(snapshot, (id) =>
      Array.findFirst(all, ({ stack }) => stack.id === id),
    );

    return [...fresh, ...kept].filter(({ stack }) => !doneIds.includes(stack.id));
  });
  const selected = $derived(
    Option.getOrUndefined(
      Option.orElse(
        Array.findFirst(rows, ({ stack }) => stack.id === selectedId),
        () => Array.head(rows),
      ),
    ),
  );
  const pending = $derived(needsYou.filter(({ stack }) => !doneIds.includes(stack.id)).length);
  const worthLeft = $derived(
    worthKnowing.filter(({ stack }) => !doneIds.includes(stack.id)).length,
  );

  const focusSelected = () => {
    if (selected) void list?.focusRow(selected.stack.id);
  };

  const showTab = (next: ActivityTab) => {
    tab = next;
    snapshot = idsOf(listFor(next));
    selectedId = null;
    mode = "live";
  };

  const pick = (item: ActivityItem, event: MouseEvent) => {
    const modality = activationModality(event);
    const again = item.stack.id === selected?.stack.id && mode === "live";

    selectedId = item.stack.id;
    mode = "live";
    pushed = true;
    entry = modality;

    if (again && modality === "pointer") focusRequest += 1;
  };

  const move = (step: number) => {
    const index = rows.findIndex(({ stack }) => stack.id === selected?.stack.id);
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + step))];

    if (!next || next.stack.id === selected?.stack.id) return;

    selectedId = next.stack.id;
    mode = "preview";
    entry = "keyboard";
    void list?.focusRow(next.stack.id);
  };

  const commit = () => {
    if (!selected) return;

    mode = "live";
    pushed = true;
    entry = "keyboard";
  };

  const finish = (label: string) => {
    if (!selected) return;

    const index = rows.findIndex(({ stack }) => stack.id === selected.stack.id);
    const next = rows[index + 1] ?? rows[index - 1];

    lastAction = { id: selected.stack.id, title: selected.stack.title, label };
    doneIds = [...doneIds, selected.stack.id];
    selectedId = next?.stack.id ?? null;
    mode = "preview";
    pushed = false;

    if (entry === "keyboard" && next) void list?.focusRow(next.stack.id);
  };

  const undo = () => {
    if (!lastAction) return;

    const { id } = lastAction;

    doneIds = doneIds.filter((done) => done !== id);
    selectedId = id;
    lastAction = null;
  };

  const back = () => {
    pushed = false;
    focusSelected();
  };

  const KEYS: Readonly<Record<string, () => void>> = {
    j: () => move(1),
    ArrowDown: () => move(1),
    k: () => move(-1),
    ArrowUp: () => move(-1),
    Enter: commit,
    e: () => finish(m.common_actions_done()),
  };

  const onkeydown = (event: KeyboardEvent) => {
    const action = KEYS[event.key];

    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;

    event.preventDefault();
    action();
  };

  $effect(() => {
    if (mode !== "preview" || selected === undefined) return;

    const timer = setTimeout(() => (mode = "live"), LIVE_DELAY_MS);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    const id = selected?.stack.id;

    if (!(id && mode === "live" && selected?.stack.tier === "worthKnowing")) return;

    const timer = setTimeout(() => {
      if (!seenIds.includes(id)) seenIds = [...seenIds, id];
    }, SEEN_AFTER_MS);

    return () => clearTimeout(timer);
  });

  onMount(() => {
    if (initialFocus === "list") requestAnimationFrame(focusSelected);
  });
</script>

{#snippet allDone()}
  <ActivityAllDone {tab} worthKnowing={worthLeft} onshow={() => showTab("worthKnowing")} />
{/snippet}

<div class="@container/activity flex h-full min-h-0 w-full bg-background">
  {#if status === "error"}
    <LabError class="flex-1" />
  {:else}
    <div
      class={cn(
        "flex min-h-0 w-full shrink-0 flex-col [@container_activity_(min-width:48rem)]:w-[22rem] [@container_activity_(min-width:48rem)]:border-e [@container_activity_(min-width:48rem)]:border-border/70",
        pushed && NARROW_HIDDEN,
      )}
    >
      {#if status === "loading"}
        <div class="px-[18px] pt-1">
          <ActivityHeader {tab} {pending} onshow={showTab} />
        </div>
        <div role="tabpanel" id={ACTIVITY_PANEL_ID} aria-labelledby={activityTabId(tab)}>
          <StackSkeleton count={5} compact class="px-2" />
        </div>
      {:else}
        <ActivityList
          bind:this={list}
          rows={status === "empty" ? [] : rows}
          selectedId={selected?.stack.id}
          {seenIds}
          {tab}
          {pending}
          onshow={showTab}
          onpick={pick}
          {onkeydown}
        >
          {#snippet empty()}
            <div class={cn("flex", WIDE_HIDDEN)}>{@render allDone()}</div>
          {/snippet}
        </ActivityList>
        {#if lastAction}
          {#key lastAction.id}
            <ActivityUndoLine label={lastAction.label} title={lastAction.title} onundo={undo} />
          {/key}
        {/if}
      {/if}
    </div>

    <section
      class={cn(
        "min-w-0 flex-1 flex-col",
        pushed ? "flex" : "hidden [@container_activity_(min-width:48rem)]:flex",
      )}
      aria-label={selected?.stack.title}
    >
      {#if status === "ready" && selected}
        <ActivityDetail
          item={selected}
          {mode}
          {entry}
          {focusRequest}
          onact={() => finish(m.common_actions_done())}
          onsnooze={() => finish(m.notifications_lab_section_snoozed())}
          onback={back}
          onescape={focusSelected}
        />
      {:else if status !== "loading"}
        {@render allDone()}
      {/if}
    </section>
  {/if}
</div>
