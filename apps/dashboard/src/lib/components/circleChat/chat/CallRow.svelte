<script lang="ts">
  import type { CallCard, ChatCallRow } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { callPath, callRecapPath } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { RECAP_VOICES_ANCHOR } from "$lib/components/calls/recap/recapVoices";
  import ChatCallFrame from "./ChatCallFrame.svelte";
  import { useChatInteraction } from "./chatInteraction.svelte";

  const SECONDS_PER_MINUTE = 60;

  interface Props {
    row: ChatCallRow;
  }

  const { row }: Props = $props();

  const interaction = useChatInteraction();
  const callNoun = useCallNoun();

  const call = $derived(row.call);
  const location = $derived({
    teamSlug: interaction.teamSlug,
    postId: call.postId,
    callId: call.callId,
  });
  const joinable = $derived(call.status === "live" || call.status === "scheduled");
  const namingVoices = $derived(call.status === "ended" && call.unnamedVoices > 0);
  const voicesHref = $derived(`${callRecapPath(location)}#${RECAP_VOICES_ANCHOR}`);

  const statusText = (card: CallCard) => {
    if (card.status === "live" && card.inRoom) return m.calls_room_card_live();
    if (card.status === "live") return m.circle_chat_stream_call_live();
    if (card.nobodyJoined) return m.circle_chat_stream_call_nobody_joined();
    if (card.status === "cancelled") return m.circle_chat_stream_call_cancelled();
    if (card.status === "scheduled" && card.scheduledFor !== null) {
      return m.circle_chat_stream_call_scheduled({
        time: new Intl.DateTimeFormat(undefined, {
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
        }).format(card.scheduledFor),
      });
    }
    if (card.status === "scheduled") return m.circle_chat_stream_call_waiting();
    if (card.durationSeconds === null) return m.circle_chat_stream_call_ended_short();

    return m.circle_chat_stream_call_ended({
      count: Math.max(1, Math.round(card.durationSeconds / SECONDS_PER_MINUTE)),
    });
  };
</script>

{#snippet voicesLine()}
  <p class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs leading-4 text-muted-foreground">
    <span class="tabular-nums">
      {m.circle_chat_stream_call_voices_need_names({ count: call.unnamedVoices })}
    </span>
    <span aria-hidden="true">·</span>
    <a
      href={voicesHref}
      class="rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {m.circle_chat_stream_call_name_them()}
    </a>
  </p>
{/snippet}

<ChatCallFrame
  callId={call.callId}
  author={call.startedBy.name}
  at={row.createdAt}
  title={call.title ?? m.circle_chat_stream_call_untitled({ noun: callNoun() })}
  live={call.status === "live"}
  headline={call.headline}
  children={namingVoices ? voicesLine : undefined}
>
  {#snippet status()}
    <span class="tabular-nums">{statusText(call)}</span>
    {#if call.participantCount > 0}
      <span aria-hidden="true">·</span>
      <span class="tabular-nums">
        {m.circle_chat_stream_call_people({ count: call.participantCount })}
      </span>
    {/if}
  {/snippet}

  {#snippet action()}
    {#if joinable}
      <Button variant="outline" size="sm" class="h-7 shrink-0" href={callPath(location)}>
        {m.circle_chat_stream_call_join()}
      </Button>
    {:else if call.status === "ended"}
      <Button variant="outline" size="sm" class="h-7 shrink-0" href={callRecapPath(location)}>
        {m.circle_chat_stream_call_summary()}
      </Button>
    {/if}
  {/snippet}
</ChatCallFrame>
