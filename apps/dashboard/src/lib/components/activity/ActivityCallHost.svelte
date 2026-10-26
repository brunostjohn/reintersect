<script module lang="ts">
  const CLOCK_TICK_MS = 30_000;

  const SEND_TO_GUESTS = "?send=guests";
</script>

<script lang="ts">
  import type { ActivitySourceOrigin } from "./activitySource";
  import type { ActivityEntry, HeaderSlots } from "./types";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import Phone from "@lucide/svelte/icons/phone";
  import { CallSummarySchema } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { callRecapPath } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Option, Schema } from "effect";
  import { goto } from "$app/navigation";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import CallSummaryPreview from "$lib/components/calls/block/CallSummaryPreview.svelte";
  import { callFacts } from "$lib/components/calls/block/callPeople";
  import { deriveCallCardState } from "$lib/components/calls/callCardState";
  import { formatScheduledPhrase, formatStartsIn } from "$lib/components/calls/callFormat";
  import { callPath } from "$lib/components/calls/callPaths";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivityCallPeople from "./ActivityCallPeople.svelte";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivitySourceWindow from "./ActivitySourceWindow.svelte";
  import { activityCallPeople } from "./activityCallPeople";
  import { ACTIVITY_CTA_PRIMARY, ACTIVITY_CTA_SECONDARY } from "./activityCta";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  const auth = useAuthContext();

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
  const people = $derived(call ? activityCallPeople(call) : []);
  const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);
  const summary = $derived(call ? Option.getOrUndefined(decodeSummary(call.summary)) : undefined);
  const note = $derived(call?.note?.trim() || null);
  const origin = $derived.by((): ActivitySourceOrigin | null => {
    if (!call) return null;
    if (call.dmMemberAId && call.dmMemberBId) {
      const personId = call.dmMemberAId === auth.memberId ? call.dmMemberBId : call.dmMemberAId;

      return { kind: "dmCall", personId, callId: call.id };
    }

    return call.teamId && entry.circle?.chat
      ? { kind: "circleChat", teamId: call.teamId, messageId: call.id }
      : null;
  });
  const name = $derived(call?.title ?? entry.title ?? untitledLabel(entry.subjectKind));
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
  const statement = $derived.by(() => {
    if (card === "live" || card === "live_empty") return m.activity_call_live_statement();
    if (call?.scheduledFor && (card === "scheduled" || card === "scheduled_joinable")) {
      return formatScheduledPhrase({ scheduledFor: call.scheduledFor, nowMs: now });
    }

    return call?.status === "ended" ? m.activity_call_ended({ facts: callFacts(call) }) : null;
  });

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
  title={name}
  {slots}
  {status}
  missing={m.activity_call_missing()}
  {statement}
  {context}
  {handled}
  handledTone={card === "hidden" ? "declined" : "done"}
  onretry={callQuery.refetch}
>
  {#snippet lead()}
    <Phone />
  {/snippet}

  {#snippet facts()}
    {#if call?.scheduledFor && (card === "scheduled" || card === "scheduled_joinable")}
      <ActivityCtaFact>
        {#snippet lead()}
          <CalendarClock class="size-4" aria-hidden="true" />
        {/snippet}
        {formatStartsIn(call.scheduledFor, now)}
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
    <ActivitySourceWindow
      {origin}
      teamSlug={entry.circle?.slug ?? null}
      label={m.activity_source_planned()}
      missing="empty"
    />
    {#if note}
      <section class="flex flex-col gap-2" data-cta-call-note="">
        <h3 class="text-sm font-medium leading-5 text-muted-foreground">
          {m.activity_call_agenda()}
        </h3>
        <p class="whitespace-pre-line text-pretty text-sm leading-6 text-foreground">{note}</p>
      </section>
    {/if}
    {#if people.length > 0}
      <ActivityCallPeople
        label={call?.status === "ended"
          ? m.activity_call_people_joined()
          : m.activity_call_people_invited()}
        {people}
      />
    {/if}
    {#if summary && card === "ended_summary"}
      <section class="flex flex-col gap-2" data-cta-call-summary="">
        <h3 class="text-sm font-medium leading-5 text-muted-foreground">
          {m.activity_call_recap()}
        </h3>
        <CallSummaryPreview {summary} />
      </section>
    {/if}
  {/snippet}

  {#snippet actions()}
    {#if joinable && place}
      <Button size="sm" class={ACTIVITY_CTA_PRIMARY} onclick={join}>
        {m.calls_action_join()}
      </Button>
    {:else if recapToSend && place}
      <Button
        size="sm"
        class={ACTIVITY_CTA_PRIMARY}
        href={`${callRecapPath(place)}${SEND_TO_GUESTS}`}
      >
        {m.activity_call_send_recap()}
      </Button>
      <Button variant="ghost" size="sm" class={ACTIVITY_CTA_SECONDARY} href={callRecapPath(place)}>
        {m.activity_call_read_summary()}
      </Button>
    {:else if card === "ended_summary" && place}
      <Button size="sm" class={ACTIVITY_CTA_PRIMARY} href={callRecapPath(place)}>
        {m.activity_call_read_summary()}
      </Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
