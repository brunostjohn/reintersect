import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { isUlid } from "@reintersect/database/ulid";
import { Array, Effect, Option } from "effect";
import { ORIGIN_ACTOR_SELECT } from "#connect/actors";

const ORIGIN_MEMBER_ACTOR = { select: { actor: { select: ORIGIN_ACTOR_SELECT } } } as const;

const EXTERNAL_ACTOR_SELECT = {
  ...ORIGIN_ACTOR_SELECT,
  sourcePeerId: true,
  externalUserId: true,
} satisfies Prisma.ActorSelect;

const CALL_SOURCE_SELECT = {
  id: true,
  teamId: true,
  postId: true,
  status: true,
  title: true,
  post: { select: { id: true, title: true, aiGeneratedTitle: true } },
  scheduledFor: true,
  durationMinutes: true,
  timeZone: true,
  shareToken: true,
  startedAt: true,
  endedAt: true,
  endReason: true,
  durationSeconds: true,
  presentCount: true,
  processingStatus: true,
  degraded: true,
  degradedGapMinutes: true,
  summary: true,
  summaryAt: true,
  recapDeletedAt: true,
  transcriptVersion: true,
  createdBy: ORIGIN_MEMBER_ACTOR,
  participants: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      kind: true,
      identity: true,
      guestName: true,
      invitedAt: true,
      present: true,
      firstJoinedAt: true,
      rsvp: true,
      createdAt: true,
      member: ORIGIN_MEMBER_ACTOR,
      actor: { select: EXTERNAL_ACTOR_SELECT },
    },
  },
  postEvents: {
    where: { kind: { in: ["callStarted", "callEnded", "callMoved"] } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      kind: true,
      callScheduledFor: true,
      actorMember: ORIGIN_MEMBER_ACTOR,
      actor: { select: EXTERNAL_ACTOR_SELECT },
    },
  },
} satisfies Prisma.CallSelect;

type CallSourcePayload = Prisma.CallGetPayload<{ select: typeof CALL_SOURCE_SELECT }>;

export interface CallSource extends Omit<CallSourcePayload, "teamId" | "postId" | "post"> {
  readonly teamId: string;
  readonly postId: string;
  readonly post: NonNullable<CallSourcePayload["post"]>;
}

export type CallSourceParticipant = CallSource["participants"][number];

export type CallSourceEvent = CallSource["postEvents"][number];

export type CallSourceActor = NonNullable<CallSourceParticipant["actor"]>;

export const loadCallSource = Effect.fn("connect.calls.loadSource")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId });

  const call = yield* db.call.findUnique({ where: { id: callId }, select: CALL_SOURCE_SELECT });

  return Option.flatMap(Option.fromNullable(call), ({ teamId, postId, post, ...row }) =>
    Option.map(
      Option.all({
        teamId: Option.fromNullable(teamId),
        postId: Option.fromNullable(postId),
        post: Option.fromNullable(post),
      }),
      (scope): CallSource => ({
        ...row,
        ...scope,
        postEvents: Array.filter(row.postEvents, ({ id }) => isUlid(id)),
      }),
    ),
  );
});

export const visibleSummary = (call: CallSource) =>
  Option.fromNullable(call.summary).pipe(
    Option.filter(() => call.processingStatus === "ready" && call.recapDeletedAt === null),
  );

export const loadSpeakerIds = Effect.fn("connect.calls.loadSpeakerIds")(function* (
  call: Pick<CallSource, "id" | "transcriptVersion">,
) {
  const db = yield* PrismaService;

  const speakers = yield* db.callTranscriptSegment.findMany({
    where: { callId: call.id, transcriptVersion: call.transcriptVersion },
    distinct: ["participantId"],
    select: { participantId: true },
  });

  return new Set(Array.map(speakers, ({ participantId }) => participantId));
});

export const joinedPeopleCount = (call: CallSource) =>
  Array.filter(
    call.participants,
    ({ kind, firstJoinedAt }) => kind !== "agent" && firstJoinedAt !== null,
  ).length;
