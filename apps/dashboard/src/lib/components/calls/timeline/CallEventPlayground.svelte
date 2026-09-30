<script lang="ts">
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import { createUlid } from "@reintersect/database/ulid";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import CallEvent from "./CallEvent.svelte";

  interface Props {
    kind?: "callStarted" | "callEnded" | "callMoved";
    processingStatus?: "transcribing" | "ready";
    firstName?: string;
    lastName?: string;
    width?: number;
  }

  const {
    kind = "callStarted",
    processingStatus = "ready",
    firstName = "Sam",
    lastName = "Okafor",
    width,
  }: Props = $props();

  const HOUR = 60 * 60_000;

  setCallsStoryZero({});
  setIsPhoneContext();

  const event = $derived({
    id: createUlid(Date.now() - 2 * HOUR),
    kind,
    rootPostId: "post-1",
    sortPath: createUlid(Date.now() - 2 * HOUR),
    actorMemberId: "member-sam",
    actorMember: { user: { firstName, lastName, name: `${firstName} ${lastName}` } },
    callScheduledFor: kind === "callMoved" ? Date.UTC(2026, 9, 2, 14, 0) : null,
    call: {
      id: "call-1",
      processingStatus,
      durationSeconds: 1452,
      participants: [1, 2, 3, 4].map((index) => ({
        id: `participant-${index}`,
        kind: "member",
        firstJoinedAt: Date.now() - 3 * HOUR,
        createdAt: Date.now() - 3 * HOUR,
      })),
    },
  } as unknown as ConversationEvent);
</script>

<div
  class="flex items-center gap-1.5 text-[13px] leading-none text-muted-foreground"
  style:max-width={width === undefined ? undefined : `${width}px`}
>
  <CallEvent {event} teamSlug="product" />
</div>
