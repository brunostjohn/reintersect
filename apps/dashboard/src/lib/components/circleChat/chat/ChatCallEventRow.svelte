<script lang="ts">
  import type { ChatSystemRow } from "$lib/components/circleChat/types";
  import type { ChatCallEvent } from "./chatCallEvent";
  import Phone from "@lucide/svelte/icons/phone";
  import PhoneMissed from "@lucide/svelte/icons/phone-missed";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { dmCallHref, dmCallRecapHref } from "$lib/components/calls/callPaths";
  import { useDmCallStart } from "$lib/components/calls/dm/dmCallStart.svelte";
  import ChatCallFrame from "./ChatCallFrame.svelte";
  import { callEventState, callMinutes } from "./chatCallEvent";
  import PlannedCallEventRow from "./PlannedCallEventRow.svelte";

  interface Props {
    row: ChatSystemRow;
    event: ChatCallEvent;
  }

  const { row, event }: Props = $props();

  const dmStart = useDmCallStart();

  const caller = $derived(row.author.isViewer);
  const state = $derived(callEventState(event, { caller }));
  const minutes = $derived(callMinutes(event.call));
  const location = $derived({ partnerMemberId: event.partnerMemberId, callId: event.callId });

  const title = $derived.by(() => {
    if (state === "recap") return m.dms_chat_call_recap();
    if (state === "declined") return m.calls_dm_row_declined_callee();
    if (state === "missed") return caller ? m.calls_dm_no_answer() : m.calls_dm_ring_missed();

    return m.circle_chat_stream_call_untitled({ noun: "call" });
  });

  const statusText = $derived.by(() => {
    if (state === "ringing") return m.dms_chat_call_ringing();
    if (state === "live") return m.circle_chat_stream_call_live();
    if (minutes === null) return m.circle_chat_stream_call_ended_short();

    return m.circle_chat_stream_call_ended({ count: minutes });
  });

  const unanswered = $derived(state === "missed" || state === "declined");

  const callBack = () =>
    void dmStart.start({
      partnerMemberId: event.partnerMemberId,
      openCallId: undefined,
      source: "dm_chat",
    });
</script>

{#snippet statusLine()}
  <span class="tabular-nums">{statusText}</span>
{/snippet}

{#if state === "scheduled" || state === "cancelled"}
  <PlannedCallEventRow {row} {event} cancelled={state === "cancelled"} />
{:else}
  <ChatCallFrame
    callId={event.callId}
    author={row.author.name}
    at={row.createdAt}
    {title}
    live={state === "live"}
    headline={state === "recap" ? (event.call?.headline ?? null) : null}
    icon={unanswered ? PhoneMissed : Phone}
    status={unanswered ? undefined : statusLine}
  >
    {#snippet action()}
      {#if state === "ringing" || state === "live"}
        <Button variant="outline" size="sm" class="h-7 shrink-0" href={dmCallHref(location)}>
          {m.circle_chat_stream_call_join()}
        </Button>
      {:else if state === "recap"}
        <Button variant="outline" size="sm" class="h-7 shrink-0" href={dmCallRecapHref(location)}>
          {m.circle_chat_stream_call_summary()}
        </Button>
      {:else if state === "missed"}
        <Button
          variant="outline"
          size="sm"
          class="h-7 shrink-0"
          disabled={dmStart.pending}
          onclick={callBack}
        >
          {caller ? m.calls_dm_call_again() : m.calls_dm_ring_call_back()}
        </Button>
      {/if}
    {/snippet}
  </ChatCallFrame>
{/if}
