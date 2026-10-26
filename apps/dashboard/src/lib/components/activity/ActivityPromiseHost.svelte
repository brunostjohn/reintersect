<script module lang="ts">
  const NAMES = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

  const OVERDUE = "text-tone-warning";
</script>

<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { createMemberCallApi } from "$lib/components/calls/room/callApi";
  import PromiseWhySummary from "$lib/components/dms/promises/PromiseWhySummary.svelte";
  import { isPromisePastDue, promiseDueLabel } from "$lib/components/dms/promises/promises";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivityFace from "./ActivityFace.svelte";
  import ActivitySourceWindow from "./ActivitySourceWindow.svelte";
  import { ACTIVITY_CTA_PRIMARY, ACTIVITY_CTA_SECONDARY } from "./activityCta";
  import { useActivityPromise } from "./activityPromise.svelte";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
    ondone: () => void;
    ondrop: () => void;
  }

  const { entry, slots, ondone, ondrop }: Props = $props();

  const now = Date.now();

  const promise = useActivityPromise(() => entry);

  const view = $derived(promise.current);
  const title = $derived(view?.text ?? entry.title ?? untitledLabel(entry.subjectKind));
  const dueLabel = $derived(view ? promiseDueLabel(view.dueAt, now) : null);
  const overdue = $derived(
    view !== null && view.state === "open" && isPromisePastDue(view.dueAt, now),
  );
  const followsUp = $derived(
    entry.verb === "nudge" && entry.needsYou && view !== null && !view.mine,
  );
  const followUpCallId = $derived(view?.origin?.kind === "call" ? view.origin.callId : null);

  let markingFollowedUp = $state(false);

  const markFollowedUp = async (callId: string) => {
    markingFollowedUp = true;

    const outcome = await createMemberCallApi({ callId }).markPromiseNudged(entry.subjectId);

    markingFollowedUp = false;
    if (outcome !== "nudged") toast.error(m.activity_follow_up_failed());
  };
  const toNames = $derived(NAMES.format(view?.to.map(({ firstName }) => firstName) ?? []));
  const probableMark = $derived(view?.probable ? "" : undefined);
  const status = $derived.by(() => {
    if (view) return "ready";
    if (promise.failed) return "failed";

    return promise.settled ? "missing" : "loading";
  });
  const sourceLabel = $derived.by(() => {
    if (view?.origin?.kind === "circleChat") {
      return m.activity_source_in_circle({
        circle: entry.circle?.name ?? m.common_labels_circle(),
      });
    }
    if (view?.origin?.kind === "call" || view?.source === "call")
      return m.activity_source_from_call();

    const partner = view?.mine ? view.to[0] : view?.owner;

    return m.activity_source_dm_with({ name: partner?.firstName ?? m.common_labels_member() });
  });
  const handled = $derived.by(() => {
    if (!view || view.state === "open" || view.closedByReintersect) return null;

    return view.state === "done" ? m.dm_extras_promise_done() : m.dm_extras_promise_dropped();
  });
</script>

<ActivityCtaHost
  kind="promise"
  {title}
  {slots}
  {status}
  missing={m.activity_promise_missing()}
  {handled}
  handledTone={view?.state === "dropped" ? "declined" : "done"}
  onretry={promise.retry}
>
  {#snippet lead()}
    <CalendarClock />
  {/snippet}

  {#snippet facts()}
    {#if view}
      {#if dueLabel}
        <ActivityCtaFact
          class={overdue ? OVERDUE : undefined}
          data-promise-due={overdue ? "overdue" : "due"}
        >
          {#snippet lead()}
            <CalendarClock class="size-3.5" aria-hidden="true" />
          {/snippet}
          <span class="tabular-nums">{dueLabel}</span>
        </ActivityCtaFact>
      {/if}
      {#if view.mine && view.to.length > 0}
        <ActivityCtaFact data-promise-people="to" data-promise-probable={probableMark}>
          {#snippet lead()}
            <span class="flex items-center -space-x-1">
              {#each view?.to ?? [] as person (person.id)}
                <ActivityFace {person} class="size-4" />
              {/each}
            </span>
          {/snippet}
          {view.probable
            ? m.activity_promise_probably_to({ names: toNames })
            : m.activity_promise_to({ names: toNames })}
        </ActivityCtaFact>
      {:else if view.mine && view.probable}
        <ActivityCtaFact data-promise-people="you" data-promise-probable="">
          {m.activity_promise_probably_yours()}
        </ActivityCtaFact>
      {:else if !view.mine && view.owner}
        <ActivityCtaFact data-promise-people="by" data-promise-probable={probableMark}>
          {#snippet lead()}
            {#if view?.owner}
              <ActivityFace person={view.owner} class="size-4" />
            {/if}
          {/snippet}
          {view.probable
            ? m.activity_promise_probably_by({ name: view.owner.firstName })
            : m.activity_promise_by({ name: view.owner.firstName })}
        </ActivityCtaFact>
      {/if}
    {/if}
  {/snippet}

  {#snippet actions()}
    {#if view?.state === "open" && followsUp}
      <div class="flex items-center gap-2" data-promise-actions="followUp">
        {#if view.href}
          <Button size="sm" class={ACTIVITY_CTA_PRIMARY} href={view.href}>
            {m.activity_open_conversation()}
          </Button>
        {/if}
        {#if followUpCallId}
          <Button
            variant="ghost"
            size="sm"
            class={ACTIVITY_CTA_SECONDARY}
            disabled={markingFollowedUp}
            onclick={() => markFollowedUp(followUpCallId)}
          >
            {m.activity_mark_followed_up()}
          </Button>
        {/if}
      </div>
    {:else if view?.state === "open"}
      <div class="flex items-center gap-2" data-promise-actions="">
        <Button size="sm" class={ACTIVITY_CTA_PRIMARY} onclick={ondone}>
          {m.dm_extras_promise_action_done()}
        </Button>
        {#if view.mine}
          <Button variant="ghost" size="sm" class={ACTIVITY_CTA_SECONDARY} onclick={ondrop}>
            {m.dm_extras_promise_action_drop()}
          </Button>
        {/if}
      </div>
    {:else if view?.closedByReintersect}
      <div class="w-full" data-promise-closed="reintersect">
        <PromiseWhySummary
          text={view.text}
          state={view.state}
          change={view.closedByReintersect}
          dueAt={view.dueAt}
          {now}
        />
      </div>
    {/if}
  {/snippet}

  {#snippet source()}
    {#if view}
      <ActivitySourceWindow
        origin={view.origin}
        teamSlug={entry.circle?.slug ?? null}
        label={sourceLabel}
      />
    {/if}
  {/snippet}
</ActivityCtaHost>
