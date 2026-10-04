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
    host?: "here" | "connected";
    by?: "member" | "external";
  }

  const {
    kind = "callStarted",
    processingStatus = "ready",
    firstName = "Sam",
    lastName = "Okafor",
    width,
    host = "here",
    by = "member",
  }: Props = $props();

  const HOUR = 60 * 60_000;

  setCallsStoryZero({});
  setIsPhoneContext();

  const externalActor = $derived({
    id: "actor-dana",
    kind: "external",
    displayName: `${firstName} ${lastName}`,
    avatarUrl: null,
    externalWorkspaceName: "Rocicorp",
    sourcePeer: { kind: "reintersect", displayName: "Rocicorp", avatarUrl: null },
  });

  const call = $derived({
    id: "call-1",
    processingStatus,
    durationSeconds: 1452,
    participants: [1, 2, 3, 4].map((index) => ({
      id: `participant-${index}`,
      kind: "member",
      firstJoinedAt: Date.now() - 3 * HOUR,
      createdAt: Date.now() - 3 * HOUR,
    })),
  });
  const mirror = $derived({
    id: "mirror-1",
    processingStatus,
    summary: processingStatus === "ready" ? {} : null,
    durationSeconds: 1452,
    people: [1, 2, 3, 4].map((index) => ({
      key: `participant-${index}`,
      identity: `external:participant-${index}`,
      kind: "external",
      actorId: null,
      name: `Person ${index}`,
      workspaceName: "Rocicorp",
      avatarUrl: null,
      present: false,
      joined: true,
      invited: false,
      rsvp: null,
      handle: null,
    })),
  });
  const event = $derived({
    id: createUlid(Date.now() - 2 * HOUR),
    kind,
    rootPostId: "post-1",
    sortPath: createUlid(Date.now() - 2 * HOUR),
    actorMemberId: by === "member" && host === "here" ? "member-sam" : null,
    actorMember:
      by === "member" && host === "here"
        ? { user: { firstName, lastName, name: `${firstName} ${lastName}` } }
        : null,
    actor: by === "external" ? externalActor : null,
    callScheduledFor: kind === "callMoved" ? Date.UTC(2026, 9, 2, 14, 0) : null,
    call: host === "here" ? call : null,
    callMirror: host === "connected" ? mirror : null,
  } as unknown as ConversationEvent);
</script>

<div
  class="flex items-center gap-1.5 text-[13px] leading-none text-muted-foreground"
  style:max-width={width === undefined ? undefined : `${width}px`}
>
  <CallEvent {event} teamSlug="product" />
</div>
