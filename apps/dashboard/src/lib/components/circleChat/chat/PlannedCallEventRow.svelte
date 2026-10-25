<script lang="ts">
  import type { CallRsvpResponse } from "$lib/components/calls/callRecord";
  import type { MoveCallArgs } from "$lib/components/calls/postCallsState.svelte";
  import type { ChatSystemRow } from "$lib/components/circleChat/types";
  import type { ChatCallEvent } from "./chatCallEvent";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import CalendarX from "@lucide/svelte/icons/calendar-x";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { Button, DropdownContextMenu, useInterval } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Duration } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import CallMenuItems from "$lib/components/calls/block/CallMenuItems.svelte";
  import CallRsvpChoices from "$lib/components/calls/block/CallRsvpChoices.svelte";
  import CallRsvpSummary from "$lib/components/calls/block/CallRsvpSummary.svelte";
  import { groupCallRsvps, viewerInvitation } from "$lib/components/calls/block/callPeople";
  import MoveCallDialog from "$lib/components/calls/block/MoveCallDialog.svelte";
  import RenameCallDialog from "$lib/components/calls/block/RenameCallDialog.svelte";
  import { isInJoinWindow } from "$lib/components/calls/callCardState";
  import {
    formatDurationMinutes,
    formatScheduledFor,
    formatStartsIn,
  } from "$lib/components/calls/callFormat";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { dmCallHref } from "$lib/components/calls/callPaths";
  import { DEFAULT_CALL_DURATION_MINUTES } from "$lib/components/calls/scheduleCallForm";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import ChatCallFrame from "./ChatCallFrame.svelte";

  const NOW_TICK = Duration.seconds(15);

  const LINE_HOLDER = "\u00a0";

  interface Props {
    row: ChatSystemRow;
    event: ChatCallEvent;
    cancelled: boolean;
  }

  const { row, event, cancelled }: Props = $props();

  const auth = useAuthContext();
  const callNoun = useCallNoun();
  const query = useZeroQuery(() => queries.calls.byId({ callId: event.callId }));
  const reschedule = useZeroMutation(() => ({
    mutator: mutators.calls.reschedule,
    errorMessage: m.calls_move_failed({ noun: callNoun() }),
  }));
  const cancel = useZeroMutation(() => ({
    mutator: mutators.calls.cancel,
    errorMessage: m.calls_cancel_failed({ noun: callNoun() }),
  }));
  const rename = useZeroMutation(() => ({
    mutator: mutators.calls.rename,
    errorMessage: m.calls_rename_failed({ noun: callNoun() }),
  }));
  const rsvp = useZeroMutation(() => ({
    mutator: mutators.calls.rsvp,
    errorMessage: m.calls_rsvp_failed(),
  }));

  let nowMs = $state(Date.now());
  let moveOpen = $state(false);
  let moveSession = $state(0);
  let renameOpen = $state(false);
  let renameSession = $state(0);
  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const call = $derived(query.current ?? null);
  const invited = $derived(!row.author.isViewer);
  const scheduledFor = $derived(cancelled ? null : (call?.scheduledFor ?? null));
  const joinable = $derived(scheduledFor !== null && isInJoinWindow(scheduledFor, nowMs));
  const rsvpGroups = $derived(call === null ? [] : groupCallRsvps(call));
  const invitation = $derived(call === null ? undefined : viewerInvitation(call, auth.memberId));

  useInterval(() => ({
    time: scheduledFor === null ? Duration.infinity : NOW_TICK,
    autoStart: true,
    execute: () => {
      nowMs = Date.now();
    },
  }));

  const closedText = $derived.by(() => {
    if (call === null) return LINE_HOLDER;

    return call.endReason === "neverJoined"
      ? m.circle_chat_stream_call_nobody_joined()
      : m.circle_chat_stream_call_cancelled();
  });

  const statusText = $derived.by(() => {
    if (cancelled) return closedText;
    if (scheduledFor === null) return LINE_HOLDER;
    if (joinable) return formatStartsIn(scheduledFor, nowMs);

    const length = formatDurationMinutes(call?.durationMinutes ?? DEFAULT_CALL_DURATION_MINUTES);

    return `${formatScheduledFor({ scheduledFor, nowMs })} · ${length}`;
  });

  const openMove = () => {
    moveSession += 1;
    moveOpen = true;
  };

  const openRename = () => {
    renameSession += 1;
    renameOpen = true;
  };

  const move = (args: MoveCallArgs) =>
    void reschedule.mutate({ ...args, eventId: createUlid(Date.now()) });

  const cancelCall = () => void cancel.mutate({ callId: event.callId });

  const saveTitle = (title: string) => void rename.mutate({ callId: event.callId, title });

  const answer = (response: CallRsvpResponse) =>
    void rsvp.mutate({ callId: event.callId, response });
</script>

{#snippet statusLine()}
  <span class="tabular-nums">{statusText}</span>
{/snippet}

{#snippet answers()}
  <div class="flex min-h-5 min-w-0 items-center">
    {#if invited}
      <CallRsvpChoices
        value={invitation?.rsvp ?? null}
        onChange={answer}
        disabled={invitation === undefined}
      />
    {:else}
      <CallRsvpSummary groups={rsvpGroups} />
    {/if}
  </div>
{/snippet}

<ChatCallFrame
  callId={event.callId}
  author={row.author.name}
  at={row.createdAt}
  title={call?.title ?? m.circle_chat_stream_call_untitled({ noun: callNoun() })}
  icon={cancelled ? CalendarX : CalendarClock}
  status={statusLine}
  children={cancelled ? undefined : answers}
>
  {#snippet action()}
    {#if !cancelled}
      <div class="flex shrink-0 items-center gap-1.5">
        {#if joinable}
          <Button
            variant="outline"
            size="sm"
            class="h-7 shrink-0"
            href={dmCallHref({ partnerMemberId: event.partnerMemberId, callId: event.callId })}
          >
            {m.circle_chat_stream_call_join()}
          </Button>
        {/if}
        <DropdownContextMenu.Root exclusive bind:dropdownOpen bind:contextMenuOpen>
          <DropdownContextMenu.Area>
            <DropdownContextMenu.Button>
              {#snippet child({ props })}
                <Button
                  {...props}
                  variant="ghost"
                  size="icon"
                  aria-label={m.calls_recap_card_actions_label({ noun: callNoun() })}
                  class="size-7 shrink-0 rounded-md text-muted-foreground"
                >
                  <Ellipsis class="size-4" />
                </Button>
              {/snippet}
            </DropdownContextMenu.Button>
          </DropdownContextMenu.Area>
          {#if dropdownOpen || contextMenuOpen}
            <CallMenuItems
              onRename={openRename}
              onMove={scheduledFor === null ? undefined : openMove}
              onCancel={cancelCall}
            />
          {/if}
        </DropdownContextMenu.Root>
      </div>
    {/if}
  {/snippet}
</ChatCallFrame>

{#if moveSession > 0 && scheduledFor !== null}
  {#key moveSession}
    <MoveCallDialog
      bind:open={moveOpen}
      callId={event.callId}
      {scheduledFor}
      durationMinutes={call?.durationMinutes ?? null}
      onSave={move}
    />
  {/key}
{/if}

{#if renameSession > 0 && !cancelled}
  {#key renameSession}
    <RenameCallDialog
      bind:open={renameOpen}
      currentTitle={call?.title ?? null}
      onSave={saveTitle}
    />
  {/key}
{/if}
