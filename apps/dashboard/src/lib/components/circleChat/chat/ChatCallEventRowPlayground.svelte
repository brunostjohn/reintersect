<script lang="ts">
  import type { CallRingOutcome } from "@reintersect/database/zero";
  import type { DmCallPhase } from "@reintersect/zero/mutations";
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { CallRsvpResponse } from "$lib/components/calls/callRecord";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { CallCardStatus, ChatSystemRow } from "$lib/components/circleChat/types";
  import { untrack } from "svelte";
  import { COMPLETE, UNKNOWN } from "$lib/components/agents/storyZero";
  import { callFixture, callParticipantFixture } from "$lib/components/calls/block/callFixtures";
  import ChatCallEventRow from "./ChatCallEventRow.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { at, STORY_PEOPLE } from "./chatStoryFixtures";

  const MINUTE_MS = 60_000;

  const CALL_ID = "call-planned";

  const VIEWER_MEMBER_ID = "member-theo";

  const PARTNER_MEMBER_ID = "member-ada";

  interface Props {
    phase?: DmCallPhase;
    status?: CallCardStatus;
    ringOutcome?: CallRingOutcome | null;
    startsInMinutes?: number;
    title?: string | null;
    answer?: CallRsvpResponse | null;
    durationSeconds?: number | null;
    headline?: string | null;
    loaded?: boolean;
    nobodyJoined?: boolean;
    byViewer?: boolean;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const {
    phase = "scheduled",
    status = "scheduled",
    ringOutcome = null,
    startsInMinutes = 2 * 24 * 60,
    title = null,
    answer = null,
    durationSeconds = null,
    headline = null,
    loaded = true,
    nobodyJoined = false,
    byViewer = true,
    theme,
    width,
  }: Props = $props();

  const firstStart = untrack(() => Date.now() + startsInMinutes * MINUTE_MS);

  let moved = $state<{ scheduledFor: number; durationMinutes: number } | null>(null);
  let renamed = $state<{ title: string | null } | null>(null);
  let answered = $state(untrack(() => answer));
  let cancelled = $state(false);

  const currentStatus = $derived(cancelled ? "cancelled" : status);
  const durationMinutes = $derived(moved?.durationMinutes ?? 30);
  const invitedAt = at(12);
  const planned = $derived(
    callFixture({
      id: CALL_ID,
      teamId: null,
      postId: null,
      createdById: byViewer ? VIEWER_MEMBER_ID : PARTNER_MEMBER_ID,
      status: currentStatus,
      scheduledFor: moved?.scheduledFor ?? firstStart,
      durationMinutes,
      title: renamed === null ? title : renamed.title,
      startedAt: null,
      endReason: nobodyJoined ? "neverJoined" : null,
      presentCount: 0,
      participants: [
        callParticipantFixture({
          firstName: "Theo",
          memberId: VIEWER_MEMBER_ID,
          firstJoinedAt: null,
          joinCount: 0,
          invitedAt: byViewer ? null : invitedAt,
          rsvp: byViewer ? null : answered,
        }),
        callParticipantFixture({
          firstName: "Ada",
          memberId: PARTNER_MEMBER_ID,
          firstJoinedAt: null,
          joinCount: 0,
          invitedAt: byViewer ? invitedAt : null,
          rsvp: byViewer ? answered : null,
        }),
      ],
    }),
  );
  const row = $derived<ChatSystemRow>({
    kind: "system",
    entryId: "entry-call-planned",
    messageId: "message-call-planned",
    createdAt: at(12),
    author: byViewer ? STORY_PEOPLE.THEO : STORY_PEOPLE.ADA,
    conversation: null,
    event: {
      kind: "call",
      callId: CALL_ID,
      phase,
      partnerMemberId: PARTNER_MEMBER_ID,
      call: { status: currentStatus, ringOutcome, startedAt: null, durationSeconds, headline },
    },
  });

  const viewFor = (queryName: string | undefined) => {
    if (queryName !== "calls.byId") return { current: undefined, details: COMPLETE };

    return loaded
      ? { current: planned, details: COMPLETE }
      : { current: undefined, details: UNKNOWN };
  };

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "calls.cancel") cancelled = true;
    if (mutatorName === "calls.rename") {
      renamed = { title: (args as { title: string }).title || null };
    }
    if (mutatorName === "calls.rsvp") {
      answered = (args as { response: CallRsvpResponse }).response;
    }
    if (mutatorName === "calls.reschedule") {
      const next = args as { scheduledFor: number; durationMinutes?: number };

      moved = {
        scheduledFor: next.scheduledFor,
        durationMinutes: next.durationMinutes ?? durationMinutes,
      };
      answered = null;
    }

    return Promise.resolve();
  };
</script>

<ChatStoryProvider {viewFor} {mutate} {theme} {width} memberId={VIEWER_MEMBER_ID}>
  {#if row.event.kind === "call"}
    <ChatCallEventRow {row} event={row.event} />
  {/if}
</ChatStoryProvider>
