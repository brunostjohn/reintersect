import type { CallParticipantKind } from "@reintersect/database/generatedClient";
import type { CallRecapUnavailableReason } from "#errors/index";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Order, pipe } from "effect";
import { CallRecapUnavailableError } from "#errors/index";
import { isRecapTokenShape } from "#schema/externalReferences/reintersectCall";
import { requireRow } from "./rows";
import { generateShareToken, hashSecret } from "./secrets";

export const CALL_RECAP_TTL = Duration.days(30);

const unavailable = (reason: CallRecapUnavailableReason) =>
  new CallRecapUnavailableError({ reason });

export interface IssueRecapTokenOptions {
  readonly inviteId: string;
  readonly nowMs: number;
}

export const issueRecapToken = Effect.fn("calls.issueRecapToken")(function* ({
  inviteId,
  nowMs,
}: IssueRecapTokenOptions) {
  const db = yield* PrismaService;

  const token = yield* generateShareToken;

  yield* db.callInvite.update({
    where: { id: inviteId },
    data: {
      recapTokenHash: hashSecret(token),
      recapExpiresAt: new Date(nowMs + Duration.toMillis(CALL_RECAP_TTL)),
    },
  });

  return token;
});

const verifyShareToken = Effect.fn("calls.verifyShareToken")(function* (token: string) {
  const db = yield* PrismaService;

  const call = yield* db.call
    .findUnique({
      where: { recapShareToken: token, organization: { publicLinksEnabled: true } },
      select: {
        id: true,
        status: true,
        processingStatus: true,
        summary: true,
        recapSharedById: true,
      },
    })
    .pipe(requireRow(() => unavailable("unknown")));

  yield* Effect.annotateCurrentSpan("call.id", call.id);

  if (call.status !== "ended" || call.processingStatus !== "ready" || call.summary === null) {
    return yield* unavailable("notReady");
  }

  return {
    source: "share" as const,
    callId: call.id,
    sharedById: call.recapSharedById,
    participantIds: Array.empty<string>(),
  };
});

export interface VerifyRecapTokenOptions {
  readonly token: string;
  readonly nowMs: number;
}

export const verifyRecapToken = Effect.fn("calls.verifyRecapToken")(function* ({
  token,
  nowMs,
}: VerifyRecapTokenOptions) {
  const db = yield* PrismaService;

  if (!isRecapTokenShape(token)) return yield* unavailable("unknown");

  const found = yield* db.callInvite.findUnique({
    where: { recapTokenHash: hashSecret(token) },
    select: {
      id: true,
      callId: true,
      recapExpiresAt: true,
      call: { select: { processingStatus: true, summary: true } },
      participants: { select: { id: true } },
    },
  });

  if (found === null) return yield* verifyShareToken(token);

  yield* Effect.annotateCurrentSpan("call.id", found.callId);

  if (found.recapExpiresAt === null || found.recapExpiresAt.getTime() <= nowMs) {
    return yield* unavailable("expired");
  }
  if (found.call.processingStatus !== "ready" || found.call.summary === null) {
    return yield* unavailable("notReady");
  }

  return {
    source: "guest" as const,
    inviteId: found.id,
    callId: found.callId,
    participantIds: Array.map(found.participants, ({ id }) => id),
  };
});

export interface MarkRecapOpenedOptions {
  readonly inviteId: string;
  readonly nowMs: number;
}

export const markRecapOpened = Effect.fn("calls.markRecapOpened")(function* ({
  inviteId,
  nowMs,
}: MarkRecapOpenedOptions) {
  const db = yield* PrismaService;

  const marked = yield* db.callInvite.updateMany({
    where: { id: inviteId, recapOpenedAt: null },
    data: { recapOpenedAt: new Date(nowMs) },
  });

  return marked.count > 0;
});

export interface SummaryHandleParticipant {
  readonly id: string;
  readonly kind: CallParticipantKind;
  readonly firstJoinedAt: Date | null;
  readonly createdAt: Date;
}

const joinOrder = Order.combine(
  Order.mapInput(
    Order.number,
    (participant: SummaryHandleParticipant) =>
      participant.firstJoinedAt?.getTime() ?? Number.POSITIVE_INFINITY,
  ),
  Order.mapInput(Order.number, (participant: SummaryHandleParticipant) =>
    participant.createdAt.getTime(),
  ),
);

export interface SummaryHandlesOptions {
  readonly participants: readonly SummaryHandleParticipant[];
  readonly speakerIds: ReadonlySet<string>;
}

export const summaryHandlesByParticipant = ({
  participants,
  speakerIds,
}: SummaryHandlesOptions) => {
  const handlesFor = (kinds: ReadonlyArray<CallParticipantKind>, prefix: string) =>
    pipe(
      participants,
      Array.filter(
        (participant) =>
          Array.contains(kinds, participant.kind) &&
          (participant.firstJoinedAt !== null || speakerIds.has(participant.id)),
      ),
      Array.sort(joinOrder),
      Array.map((participant, index) => [participant.id, `${prefix}${index + 1}`] as const),
    );

  return new Map<string, string>([
    ...handlesFor(["member"], "m"),
    ...handlesFor(["guest", "external"], "g"),
  ]);
};
