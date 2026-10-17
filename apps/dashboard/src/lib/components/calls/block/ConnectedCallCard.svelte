<script lang="ts">
  import type { CallCardState } from "$lib/components/calls/callCardState";
  import type { CallMirror } from "$lib/components/calls/callMirror";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Phone from "@lucide/svelte/icons/phone";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import {
    joinedMirrorPeople,
    mirrorFacts,
    mirrorPeople,
    mirrorSummary,
    presentMirrorPeople,
    toMirrorCallPerson,
  } from "$lib/components/calls/callMirror";
  import { testIdProps } from "$lib/utils";
  import CallCardPresence from "./CallCardPresence.svelte";
  import CallCardRow from "./CallCardRow.svelte";
  import CallRsvpSummary from "./CallRsvpSummary.svelte";
  import CallSummaryPreview from "./CallSummaryPreview.svelte";
  import { mirrorRsvpGroups } from "./callPeople";

  const HOVER_UNLESS_CONTROL =
    "[@media(hover:hover){&:hover:not(:has([data-card-control]:hover))}]:bg-muted/40";

  interface Props {
    mirror: CallMirror;
    cardState: Exclude<CallCardState, "hidden">;
    nowMs: number;
    detached: boolean;
    joinPending?: boolean;
    callHref?: string;
    summaryHref?: string;
    onJoin?: () => void;
  }

  const {
    mirror,
    cardState,
    nowMs,
    detached,
    joinPending = false,
    callHref,
    summaryHref,
    onJoin,
  }: Props = $props();

  const upcoming = $derived(cardState === "scheduled" || cardState === "scheduled_joinable");
  const ongoing = $derived(cardState === "live" || cardState === "live_empty");
  const people = $derived(mirrorPeople(mirror));
  const present = $derived(presentMirrorPeople(people).map(toMirrorCallPerson));
  const summary = $derived(cardState === "ended_summary" ? mirrorSummary(mirror) : null);
  const rsvpGroups = $derived(upcoming ? mirrorRsvpGroups(people) : []);
  const join = $derived(detached ? undefined : onJoin);
  const href = $derived.by(() => {
    if (upcoming || ongoing) return detached ? undefined : callHref;

    return cardState === "ended_summary" ? summaryHref : undefined;
  });
  const label = $derived(
    upcoming
      ? m.connect_calls_card_scheduled_label({ workspace: mirror.originWorkspaceName })
      : m.connect_calls_card_label({ workspace: mirror.originWorkspaceName }),
  );
</script>

{#snippet host()}
  <ExternalAuthorSubtitle workspaceName={mirror.originWorkspaceName} peerKind="reintersect" />
{/snippet}

<article
  class={cn(
    "@container relative rounded-lg border border-border bg-card px-2.5 py-2 transition-colors",
    href && HOVER_UNLESS_CONTROL,
  )}
  data-call-id={mirror.id}
  data-call-state={cardState}
  data-call-detached={detached ? "" : undefined}
  aria-label={label}
  {...testIdProps("connectedCallCard")}
>
  <CallCardRow
    call={mirror}
    {cardState}
    {nowMs}
    facts={mirrorFacts(mirror)}
    {present}
    recapDeleted={cardState === "ended_recap_deleted"
      ? m.calls_recap_card_recap_deleted()
      : undefined}
    notice={detached ? m.connect_calls_card_detached() : undefined}
    {joinPending}
    {href}
    linkTestId={cardState === "ended_summary" ? "connectedCallSummaryOpen" : undefined}
    onOpen={upcoming || ongoing ? join : undefined}
    onJoin={join}
    icon={upcoming ? CalendarPlus : Phone}
    qualifier={host}
  />

  {#if summary}
    <div class="pt-2.5">
      <CallSummaryPreview {summary} />
    </div>

    <div class="mt-2 flex min-w-0 items-center gap-3 border-t border-border/70 pt-2">
      <CallCardPresence people={joinedMirrorPeople(people).map(toMirrorCallPerson)} />
      {#if mirror.degraded && mirror.degradedGapMinutes !== null}
        <span class="min-w-0 truncate text-[11px] leading-4 text-muted-foreground">
          {m.calls_recap_card_untranscribed_minutes({ count: mirror.degradedGapMinutes })}
        </span>
      {/if}
    </div>
  {:else if rsvpGroups.length > 0}
    <div
      class="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/70 pt-2"
    >
      <CallRsvpSummary groups={rsvpGroups} />
    </div>
  {/if}
</article>
