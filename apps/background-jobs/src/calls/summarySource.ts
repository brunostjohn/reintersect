import type { CallParticipant } from "@reintersect/database/generatedClient";
import type { CallSummarySource } from "./types";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { externalSpeakerName, voiceNumberName } from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, DateTime, Effect, Match, Option, pipe, String } from "effect";
import { circleFirstName } from "#calls/live/circleMembers";
import { readableCallChat } from "./chatText";

const GUEST_FALLBACK_NAME = "Guest";

const FALLBACK_TIME_ZONE = "UTC";

const USER_NAME_SELECT = { select: { name: true, firstName: true, lastName: true } } as const;

const elapsedSeconds = (startedAt: Date | null, endedAt: Date | null) =>
  startedAt === null || endedAt === null
    ? 0
    : Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000));

const localCallDate = (at: Date | null, timeZone: string | null) =>
  pipe(
    Option.fromNullable(at),
    Option.flatMap((date) =>
      pipe(
        DateTime.makeZoned(date, { timeZone: timeZone ?? FALLBACK_TIME_ZONE }),
        Option.orElse(() => DateTime.makeZoned(date, { timeZone: FALLBACK_TIME_ZONE })),
      ),
    ),
    Option.map(DateTime.formatIsoDate),
    Option.getOrNull,
  );

const summaryKindOf = ({ kind, memberId }: Pick<CallParticipant, "kind" | "memberId">) =>
  Match.value(kind).pipe(
    Match.when("external", () => "guest" as const),
    Match.when("voice", () => (memberId === null ? ("guest" as const) : ("member" as const))),
    Match.orElse((other) => other),
  );

interface LoadCallSummarySourceOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export const loadCallSummarySource = Effect.fn("call.summary.loadSource")(function* ({
  callId,
  transcriptVersion,
}: LoadCallSummarySourceOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: {
      title: true,
      timeZone: true,
      scheduledFor: true,
      createdById: true,
      durationSeconds: true,
      startedAt: true,
      endedAt: true,
      timelineOriginMs: true,
      organization: { select: { name: true, emailDomain: true } },
      participants: {
        select: {
          id: true,
          kind: true,
          memberId: true,
          personId: true,
          deviceParticipantId: true,
          voiceIndex: true,
          guestName: true,
          guestEmail: true,
          invite: { select: { email: true } },
          firstJoinedAt: true,
          createdAt: true,
          member: { select: { user: USER_NAME_SELECT } },
          actor: { select: { externalWorkspaceName: true } },
          person: { select: { name: true, email: true, memberId: true } },
        },
      },
      chatMessages: {
        orderBy: { createdAt: "asc" },
        select: { id: true, participantId: true, body: true, createdAt: true },
      },
      liveItems: {
        where: { transcriptVersion },
        orderBy: [{ segmentSeq: "asc" }, { id: "asc" }],
        select: {
          kind: true,
          status: true,
          text: true,
          segmentSeq: true,
          ownerParticipantId: true,
          reassignedById: true,
          addresseeMemberId: true,
        },
      },
    },
  });
  const segments = yield* db.callTranscriptSegment.findMany({
    where: { callId, transcriptVersion },
    orderBy: [{ startMs: "asc" }, { seq: "asc" }],
    select: { seq: true, participantId: true, startMs: true, text: true },
  });
  const addressees = yield* db.member.findMany({
    where: {
      id: {
        in: Array.dedupe(
          Array.filterMap(call.liveItems, (item) => Option.fromNullable(item.addresseeMemberId)),
        ),
      },
    },
    select: { id: true, user: USER_NAME_SELECT },
  });

  const chat = yield* readableCallChat(call.chatMessages);
  const voiceNumbers = voiceDisplayNumbers(call.participants);
  const addresseeNames = new Map(
    Array.filterMap(addressees, ({ id, user }) =>
      Option.map(circleFirstName(user), (firstName) => [id, firstName] as const),
    ),
  );

  const source: CallSummarySource = {
    workspaceName: call.organization.name,
    callTitle: call.title,
    callDate: localCallDate(call.startedAt ?? call.scheduledFor, call.timeZone),
    workspaceEmailDomain: call.organization.emailDomain,
    creatorMemberId: call.createdById,
    participants: Array.map(call.participants, (participant) => ({
      id: participant.id,
      kind: summaryKindOf(participant),
      memberId: participant.memberId,
      personId: participant.personId,
      personMemberId: participant.person?.memberId ?? null,
      name: Match.value(participant).pipe(
        Match.when({ kind: "external" }, ({ guestName, actor }) =>
          externalSpeakerName({
            name: guestName ?? GUEST_FALLBACK_NAME,
            workspaceName: actor?.externalWorkspaceName ?? null,
          }),
        ),
        Match.when({ kind: "voice" }, ({ id, member, person, voiceIndex }) =>
          member === null
            ? (person?.name ?? voiceNumberName(voiceNumbers.get(id) ?? (voiceIndex ?? 0) + 1))
            : userDisplayName(member.user),
        ),
        Match.orElse(({ guestName, member }) =>
          member === null ? (guestName ?? GUEST_FALLBACK_NAME) : userDisplayName(member.user),
        ),
      ),
      email:
        participant.invite?.email ?? participant.guestEmail ?? participant.person?.email ?? null,
      joinedAtMs: participant.firstJoinedAt?.getTime() ?? null,
      createdAtMs: participant.createdAt.getTime(),
    })),
    chat: pipe(
      chat,
      Array.filter(({ text }) => String.isNonEmpty(text)),
      Array.map(({ participantId, createdAt, text }) => ({
        participantId,
        atMs: createdAt.getTime(),
        text,
      })),
    ),
    segments,
    liveItems: Array.map(call.liveItems, (item) => ({
      kind: item.kind,
      seq: item.segmentSeq,
      ownerParticipantId: item.ownerParticipantId,
      ownerSetOnCall: item.reassignedById !== null,
      struck: item.status === "dismissed",
      addresseeName: pipe(
        Option.fromNullable(item.addresseeMemberId),
        Option.flatMap((memberId) => Option.fromNullable(addresseeNames.get(memberId))),
        Option.getOrNull,
      ),
      text: item.text,
    })),
    timelineOriginMs: Number(call.timelineOriginMs ?? 0n),
    durationSeconds: call.durationSeconds ?? elapsedSeconds(call.startedAt, call.endedAt),
  };

  return source;
});
