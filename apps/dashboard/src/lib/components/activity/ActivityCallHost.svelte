<script module lang="ts">
  const CLOCK_TICK_MS = 30_000;

  const SEND_TO_GUESTS = "?send=guests";
</script>

<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import Radio from "@lucide/svelte/icons/radio";
  import { CallSummarySchema } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { callRecapPath, conversationPath } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Option, Schema } from "effect";
  import { goto } from "$app/navigation";
  import CallCardPresence from "$lib/components/calls/block/CallCardPresence.svelte";
  import CallSummaryPreview from "$lib/components/calls/block/CallSummaryPreview.svelte";
  import { callFacts, toCallPerson } from "$lib/components/calls/block/callPeople";
  import { deriveCallCardState } from "$lib/components/calls/callCardState";
  import { formatScheduledPhrase, formatStartsIn } from "$lib/components/calls/callFormat";
  import { callPath } from "$lib/components/calls/callPaths";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivitySource from "./ActivitySource.svelte";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  let now = $state(Date.now());

  const callQuery = useZeroQuery(() => queries.calls.byId({ callId: entry.subjectId }));
  const noun = $derived(entry.circle ? "meeting" : "call");
  const call = $derived(callQuery.current);
  const card = $derived(call ? deriveCallCardState(call, now) : null);
  const place = $derived.by(() => {
    const teamSlug = entry.circle?.slug;
    const postId = call?.postId ?? entry.postId;

    return teamSlug && postId ? { teamSlug, postId, callId: entry.subjectId } : null;
  });
  const people = $derived(
    (call?.participants ?? []).filter(({ kind }) => kind !== "agent").map(toCallPerson),
  );
  const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);
  const summary = $derived(call ? Option.getOrUndefined(decodeSummary(call.summary)) : undefined);
  const note = $derived(call?.note?.trim() || null);
  const conversationHref = $derived(
    place ? conversationPath({ teamSlug: place.teamSlug, postId: place.postId }) : null,
  );
  const sourceReady = $derived(note !== null || people.length > 0 || summary !== undefined);
  const joinable = $derived(
    card === "live" || card === "live_empty" || card === "scheduled_joinable",
  );
  const recapToSend = $derived(entry.reason === "callRecapToSend" && card === "ended_summary");
  const status = $derived.by(() => {
    if (call) return "ready";
    if (callQuery.error !== undefined) return "failed";

    return callQuery.complete ? "missing" : "loading";
  });
  const handled = $derived.by(() => {
    if (card === "hidden") return m.calls_not_joinable_cancelled({ noun });
    if (card === "ended_working") return m.activity_call_summary_pending();
    if (card === "ended_no_transcript" || card === "ended_failed" || card === "ended_recap_deleted")
      return m.calls_not_joinable_ended({ noun });

    return null;
  });
  const context = $derived(card === "scheduled" ? m.calls_not_joinable_too_early({ noun }) : null);

  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), CLOCK_TICK_MS);

    return () => clearInterval(timer);
  });

  const join = () => {
    if (place === null) return;

    void goto(callPath(place), {
      state: { callEntry: { skipPreview: false, source: "activity" } },
    });
  };
</script>

<ActivityCtaHost
  kind="call"
  title={call?.title ?? entry.title ?? untitledLabel(entry.subjectKind)}
  {slots}
  {status}
  missing={m.activity_call_missing()}
  {context}
  {handled}
  onretry={callQuery.refetch}
>
  {#snippet facts()}
    {#if call && (card === "live" || card === "live_empty")}
      <ActivityCtaFact class="text-foreground">
        {#snippet lead()}
          <Radio class="size-3.5 text-red-500" aria-hidden="true" />
        {/snippet}
        {m.activity_call_live_now()}
      </ActivityCtaFact>
    {:else if call?.scheduledFor && (card === "scheduled" || card === "scheduled_joinable")}
      <ActivityCtaFact>
        {#snippet lead()}
          <CalendarClock class="size-3.5" aria-hidden="true" />
        {/snippet}
        {formatScheduledPhrase({ scheduledFor: call.scheduledFor, nowMs: now })}
        <span aria-hidden="true">·</span>
        {formatStartsIn(call.scheduledFor, now)}
      </ActivityCtaFact>
    {:else if call && call.status === "ended"}
      <ActivityCtaFact>
        {#snippet lead()}
          <CalendarClock class="size-3.5" aria-hidden="true" />
        {/snippet}
        {m.activity_call_ended({ facts: callFacts(call) })}
      </ActivityCtaFact>
    {/if}
    {#if entry.circle}
      <ActivityCtaFact>
        {#snippet lead()}
          <span aria-hidden="true">{entry.circle?.emoji}</span>
        {/snippet}
        {entry.circle.name}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet source()}
    <ActivitySource
      state={sourceReady ? "ready" : "empty"}
      note={m.activity_call_no_source()}
      href={conversationHref}
      hrefLabel={m.activity_open_conversation()}
    >
      {#if note}
        <p
          class="whitespace-pre-line text-pretty text-[13px] leading-5 text-foreground/85"
          data-cta-call-note=""
        >
          {note}
        </p>
      {/if}
      {#if people.length > 0}
        <div class="flex min-w-0 flex-col gap-1.5" data-cta-people="">
          <h4 class="text-[13px] font-medium leading-5 text-foreground">
            {m.activity_call_attendees()}
          </h4>
          <CallCardPresence {people} />
          <p class="text-[13px] leading-5 text-muted-foreground">
            {people.map(({ name }) => name).join(", ")}
          </p>
        </div>
      {/if}
      {#if summary}
        <div class="rounded-lg border border-border/60 px-3 py-2.5" data-cta-call-summary="">
          <CallSummaryPreview {summary} />
        </div>
      {/if}
    </ActivitySource>
  {/snippet}

  {#snippet actions()}
    {#if joinable && place}
      <Button size="sm" class="h-8 px-3 text-[13px]" onclick={join}>{m.calls_action_join()}</Button>
    {:else if recapToSend && place}
      <Button
        size="sm"
        class="h-8 px-3 text-[13px]"
        href={`${callRecapPath(place)}${SEND_TO_GUESTS}`}
      >
        {m.activity_call_send_recap()}
      </Button>
      <Button variant="ghost" size="sm" class="h-8 px-3 text-[13px]" href={callRecapPath(place)}>
        {m.activity_call_read_summary()}
      </Button>
    {:else if card === "ended_summary" && place}
      <Button size="sm" class="h-8 px-3 text-[13px]" href={callRecapPath(place)}>
        {m.activity_call_read_summary()}
      </Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
