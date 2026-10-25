import type { Prisma } from "@reintersect/database/generatedClient";
import {
  callDebriefRef,
  callSummaryOwnerName,
  resolveSummaryHandles,
  summaryCitedSeqs,
  summaryProbableRefs,
} from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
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
      memberId: true,
      personId: true,
      deviceParticipantId: true,
      voiceIndex: true,
      voiceResolution: true,
      member: ORIGIN_MEMBER_ACTOR,
      actor: { select: EXTERNAL_ACTOR_SELECT },
      person: { select: { name: true, memberId: true } },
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

export const summaryHandleParticipant = ({
  id,
  kind,
  firstJoinedAt,
  createdAt,
  memberId,
  personId,
  person,
}: CallSourceParticipant) => ({
  id,
  kind: kind === "external" ? ("guest" as const) : kind,
  firstJoinedAt,
  createdAt,
  memberId,
  personId,
  personMemberId: person?.memberId ?? null,
});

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

export const loadSummaryCredits = Effect.fn("connect.calls.loadSummaryCredits")(function* (
  call: CallSource,
) {
  const db = yield* PrismaService;

  const speakerIds = yield* loadSpeakerIds(call);
  const handles = resolveSummaryHandles({
    participants: Array.map(call.participants, summaryHandleParticipant),
    speakerIds,
    stored: call.summary?.handles,
  });
  const probableRefs = yield* Option.match(Option.fromNullable(call.summary), {
    onNone: () => Effect.succeed(Array.empty<string>()),
    onSome: (summary) =>
      db.callTranscriptSegment
        .findMany({
          where: {
            callId: call.id,
            transcriptVersion: call.transcriptVersion,
            seq: { in: summaryCitedSeqs(summary) },
          },
          select: { seq: true, participantId: true },
        })
        .pipe(
          Effect.map((segments) =>
            summaryProbableRefs({ summary, handles, participants: call.participants, segments }),
          ),
        ),
  });

  return { handles, probableRefs: new Set(probableRefs) };
});

export interface SummaryOwners {
  readonly names: ReadonlyMap<string, string>;
  readonly probableRefs: ReadonlySet<string>;
}

export const summaryStepOwner = (owners: SummaryOwners, owner: string | null, index: number) =>
  callSummaryOwnerName({
    owner,
    nameOf: (handle) =>
      Option.map(Option.fromNullable(owners.names.get(handle)), (name) =>
        owners.probableRefs.has(callDebriefRef({ _tag: "nextStep", index }))
          ? m.calls_recap_owner_probably({ name })
          : name,
      ),
    reintersect: m.common_labels_reintersect(),
  });

export const joinedPeopleCount = (call: CallSource) =>
  Array.filter(
    call.participants,
    ({ kind, firstJoinedAt }) => kind !== "agent" && firstJoinedAt !== null,
  ).length;
