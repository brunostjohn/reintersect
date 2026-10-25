<script lang="ts">
  import type { CallCardState } from "$lib/components/calls/callCardState";
  import type { CallRecord, CallRsvpResponse } from "$lib/components/calls/callRecord";
  import AudioLines from "@lucide/svelte/icons/audio-lines";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Phone from "@lucide/svelte/icons/phone";
  import { CallSummarySchema, voiceDisplayNumbers } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { Array, Option, Schema } from "effect";
  import { goto } from "$app/navigation";
  import { joinedParticipants } from "$lib/components/calls/callCardState";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { testIdProps } from "$lib/utils";
  import CallCardPresence from "./CallCardPresence.svelte";
  import CallCardRow from "./CallCardRow.svelte";
  import CallMenuItems from "./CallMenuItems.svelte";
  import CallRsvpChoices from "./CallRsvpChoices.svelte";
  import CallRsvpSummary from "./CallRsvpSummary.svelte";
  import CallSummaryPreview from "./CallSummaryPreview.svelte";
  import {
    callFacts,
    groupCallRsvps,
    presentParticipants,
    recapDeletedLabel,
    toCallPerson,
    viewerInvitation,
  } from "./callPeople";

  const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);

  const HOVER_UNLESS_CONTROL =
    "[@media(hover:hover){&:hover:not(:has([data-card-control]:hover))}]:bg-muted/40";

  interface Props {
    call: CallRecord;
    cardState: Exclude<CallCardState, "hidden">;
    nowMs: number;
    canCancel?: boolean;
    joinPending?: boolean;
    viewerMemberId?: string;
    recapDeleterName?: string;
    callHref?: string;
    summaryHref?: string;
    transcriptHref?: string;
    onOpen?: () => void;
    onJoin?: () => void;
    onCopyLink?: () => void;
    onCancel?: () => void;
    onEnd?: () => void;
    onRetry?: () => void;
    onRename?: () => void;
    onMove?: () => void;
    onInvite?: () => void;
    onRsvp?: (response: CallRsvpResponse) => void;
  }

  const {
    call,
    cardState,
    nowMs,
    canCancel = false,
    joinPending = false,
    viewerMemberId,
    recapDeleterName,
    callHref,
    summaryHref,
    transcriptHref,
    onOpen,
    onJoin,
    onCopyLink,
    onCancel,
    onEnd,
    onRetry,
    onRename,
    onMove,
    onInvite,
    onRsvp,
  }: Props = $props();

  const callNoun = useCallNoun();

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const upcoming = $derived(cardState === "scheduled" || cardState === "scheduled_joinable");
  const ongoing = $derived(cardState === "live" || cardState === "live_empty");
  const summary = $derived(Option.getOrUndefined(decodeSummary(call.summary)));
  const voiceNumbers = $derived(voiceDisplayNumbers(call.participants));
  const joined = $derived(
    Array.map(joinedParticipants(call.participants), (participant) =>
      toCallPerson(participant, voiceNumbers),
    ),
  );
  const present = $derived(
    cardState === "live"
      ? Array.map(presentParticipants(call.participants), (participant) =>
          toCallPerson(participant, voiceNumbers),
        )
      : [],
  );
  const facts = $derived(callFacts(call));
  const rsvpGroups = $derived(upcoming ? groupCallRsvps(call) : []);
  const invitation = $derived(
    upcoming && viewerMemberId !== undefined ? viewerInvitation(call, viewerMemberId) : undefined,
  );
  const recapDeleted = $derived(
    cardState === "ended_recap_deleted"
      ? recapDeletedLabel({ call, viewerMemberId, deleterName: recapDeleterName })
      : undefined,
  );

  const menu = $derived({
    onCopyLink: upcoming || ongoing ? onCopyLink : undefined,
    onViewTranscript:
      cardState === "ended_summary" && transcriptHref ? () => void goto(transcriptHref) : undefined,
    onInvite: upcoming || ongoing ? onInvite : undefined,
    onRename,
    onMove: upcoming ? onMove : undefined,
    onCancel: upcoming && canCancel ? onCancel : undefined,
    onEnd: ongoing ? onEnd : undefined,
  });
  const hasMenu = $derived(Object.values(menu).some((action) => action !== undefined));
  const href = $derived.by(() => {
    if (upcoming || ongoing) return callHref;
    if (recapDeleted !== undefined) return undefined;

    return summaryHref;
  });
</script>

{#snippet menuButton()}
  <DropdownContextMenu.Button>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        data-card-control
        aria-label={m.calls_recap_card_actions_label({ noun: callNoun() })}
        class="relative z-10 size-6 shrink-0 rounded-md text-muted-foreground"
      >
        <Ellipsis class="size-4" />
      </Button>
    {/snippet}
  </DropdownContextMenu.Button>
{/snippet}

<!-- biome-ignore lint/a11y/noStaticElementInteractions: propagation guard, not a control -->
<div class="contents" role="presentation" oncontextmenu={(event) => event.stopPropagation()}>
  <DropdownContextMenu.Root exclusive bind:dropdownOpen bind:contextMenuOpen>
    <DropdownContextMenu.Area class="block" disabled={!hasMenu}>
      <article
        class={cn(
          "@container relative rounded-lg border border-border bg-card px-2.5 py-2 transition-colors",
          href && HOVER_UNLESS_CONTROL,
        )}
        data-call-id={call.id}
        data-call-state={cardState}
        aria-label={upcoming ? m.calls_recap_card_scheduled_label() : m.calls_recap_card_label()}
        {...testIdProps("callCard")}
      >
        <CallCardRow
          {call}
          {cardState}
          {nowMs}
          {facts}
          {present}
          {recapDeleted}
          {joinPending}
          {href}
          linkTestId={cardState === "ended_summary" ? "callSummaryOpen" : undefined}
          onOpen={upcoming || ongoing ? onOpen : undefined}
          {onJoin}
          {onCopyLink}
          {onRetry}
          icon={upcoming ? CalendarPlus : Phone}
        >
          {#snippet menu()}
            {#if hasMenu}
              {@render menuButton()}
            {/if}
          {/snippet}
        </CallCardRow>

        {#if cardState === "ended_summary"}
          {#if summary}
            <div class="pt-2.5">
              <CallSummaryPreview {summary} />
            </div>
          {/if}

          <div class="mt-2 flex min-w-0 items-center gap-3 border-t border-border/70 pt-2">
            <div class="shrink-0">
              <CallCardPresence people={joined} />
            </div>
            {#if call.degraded && call.degradedGapMinutes !== null}
              <span class="min-w-0 truncate text-[11px] leading-4 text-muted-foreground">
                {m.calls_recap_card_untranscribed_minutes({ count: call.degradedGapMinutes })}
              </span>
            {/if}
            {#if transcriptHref}
              <Button
                href={transcriptHref}
                variant="ghost"
                size="sm"
                data-card-control
                class="relative z-10 ml-auto h-7 shrink-0 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground"
              >
                <AudioLines class="size-3.5" />
                {m.calls_recap_transcript_label()}
              </Button>
            {/if}
          </div>
        {:else if rsvpGroups.length > 0 || invitation}
          <div
            class="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/70 pt-2"
          >
            <CallRsvpSummary groups={rsvpGroups} />
            {#if invitation && onRsvp}
              <div class="relative z-10" data-card-control>
                <CallRsvpChoices value={invitation.rsvp} onChange={onRsvp} />
              </div>
            {/if}
          </div>
        {/if}
      </article>
    </DropdownContextMenu.Area>

    {#if hasMenu && (dropdownOpen || contextMenuOpen)}
      <CallMenuItems {...menu} />
    {/if}
  </DropdownContextMenu.Root>
</div>
