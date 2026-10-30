import type { WaitingEvidence } from "@reintersect/chat-structuring/status";
import type { DmMessageRow } from "./load.ts";
import type { DmDirectClear, DmWaitingMark } from "./structure.ts";
import type { DmAgreement, DmPair, DmPairStateSnapshot } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { clearDmDirect, markDmWaiting } from "#notifications/dmActivity";
import { partnerOf } from "./structure.ts";

export interface SettledAskWrite {
  readonly atMs: number;
  readonly heardThroughMs: number;
}

export interface PairStateRunWrite {
  readonly requestKey: string;
  readonly settledTaskLogId: string | null;
  readonly messageIds: ReadonlyArray<string>;
}

export interface WritePairStateOptions {
  readonly pair: DmPair;
  readonly previous: DmPairStateSnapshot;
  readonly evidence: ReadonlyArray<WaitingEvidence>;
  readonly agreement: Option.Option<DmAgreement>;
  readonly settledAsk: Option.Option<SettledAskWrite>;
  readonly run: PairStateRunWrite;
  readonly waitingFromMs: number;
  readonly nowMs: number;
}

export const writePairState = Effect.fn("dmExtras.apply.writePairState")(function* ({
  pair,
  previous,
  evidence,
  agreement,
  settledAsk,
  run,
  waitingFromMs,
  nowMs,
}: WritePairStateOptions) {
  const db = yield* PrismaService;

  const now = new Date(nowMs);
  const waitingOnMemberIds = Array.map(evidence, ({ personId }) => personId);
  const waitingSince = Array.isNonEmptyReadonlyArray(waitingOnMemberIds)
    ? new Date(Option.getOrElse(previous.waitingSince, () => waitingFromMs))
    : null;
  const fields = {
    waitingOnMemberIds,
    waitingEvidenceMessageIds: Array.flatMap(evidence, ({ messageIds }) => messageIds),
    waitingSince,
    structuredAt: now,
    ...Option.match(agreement, {
      onNone: () => ({}),
      onSome: ({ candidate, statement, evidenceMessageIds, agreedAtMs }) => ({
        agreedMessageId: candidate.proposalId,
        agreedStatement: statement,
        agreedEvidenceMessageIds: [...evidenceMessageIds],
        agreedAt: new Date(agreedAtMs),
        agreedClearedAt: null,
      }),
    }),
    ...Option.match(settledAsk, {
      onNone: () => ({}),
      onSome: ({ atMs, heardThroughMs }) => ({
        settledAskAt: new Date(atMs),
        settledHeardThroughAt: new Date(heardThroughMs),
      }),
    }),
  };

  yield* db.$transaction(
    Effect.gen(function* () {
      const state = yield* db.dmPairState.upsert({
        where: { memberAId_memberBId: { memberAId: pair.memberAId, memberBId: pair.memberBId } },
        create: {
          organizationId: pair.organizationId,
          memberAId: pair.memberAId,
          memberBId: pair.memberBId,
          ...fields,
          revision: 1,
        },
        update: { ...fields, revision: { increment: 1 } },
      });

      yield* db.dmPairStateRun.create({
        data: {
          organizationId: state.organizationId,
          memberAId: state.memberAId,
          memberBId: state.memberBId,
          revision: state.revision,
          source: "machine",
          requestKey: run.requestKey,
          settledTaskLogId: run.settledTaskLogId,
          messageIds: [...run.messageIds],
          waitingOnMemberIds: state.waitingOnMemberIds,
          waitingEvidenceMessageIds: state.waitingEvidenceMessageIds,
          waitingSince: state.waitingSince,
          agreedMessageId: state.agreedMessageId,
          agreedStatement: state.agreedStatement,
          agreedEvidenceMessageIds: state.agreedEvidenceMessageIds,
          agreedAt: state.agreedAt,
          agreedClearedAt: state.agreedClearedAt,
          settledAskAt: state.settledAskAt,
          settledHeardThroughAt: state.settledHeardThroughAt,
          structuredAt: state.structuredAt,
        },
      });
    }),
  );
});

export interface ApplyWaitingSeamsOptions {
  readonly marks: ReadonlyArray<DmWaitingMark>;
  readonly clears: ReadonlyArray<DmDirectClear>;
}

export const applyWaitingSeams = Effect.fn("dmExtras.apply.waitingSeams")(function* ({
  marks,
  clears,
}: ApplyWaitingSeamsOptions) {
  yield* Effect.forEach(marks, markDmWaiting, { discard: true });
  yield* Effect.forEach(clears, clearDmDirect, { discard: true });
});

export interface WritePromiseCursorOptions {
  readonly pair: DmPair;
  readonly through: DmMessageRow;
}

export const writePromiseCursor = Effect.fn("dmExtras.apply.promiseCursor")(function* ({
  pair,
  through,
}: WritePromiseCursorOptions) {
  const db = yield* PrismaService;

  yield* db.dmPairState.update({
    where: { memberAId_memberBId: { memberAId: pair.memberAId, memberBId: pair.memberBId } },
    data: { promisesThroughAt: through.createdAt, promisesThroughId: through.id },
  });
});

export interface AnswerNoReplyFollowUpsOptions {
  readonly pair: DmPair;
  readonly nowMs: number;
}

export const answerNoReplyFollowUps = Effect.fn("dmExtras.apply.answerFollowUps")(function* ({
  pair,
  nowMs,
}: AnswerNoReplyFollowUpsOptions) {
  const db = yield* PrismaService;

  const pending = yield* db.followUp.findMany({
    where: {
      kind: "noReplyBy",
      status: "pending",
      OR: [
        { memberId: pair.memberAId, partnerMemberId: pair.memberBId },
        { memberId: pair.memberBId, partnerMemberId: pair.memberAId },
      ],
    },
    select: { id: true, memberId: true, dmMessage: { select: { createdAt: true } } },
  });
  const answered = yield* Effect.filter(pending, ({ memberId, dmMessage }) =>
    Option.match(Option.fromNullable(dmMessage), {
      onNone: () => Effect.succeed(false),
      onSome: ({ createdAt }) =>
        db.memberChatMessage
          .count({
            where: {
              ...PUBLISHED_DM,
              kind: "message",
              fromMemberId: partnerOf(pair, memberId),
              toMemberId: memberId,
              createdAt: { gt: createdAt },
            },
          })
          .pipe(Effect.map((count) => count > 0)),
    }),
  );

  if (!Array.isNonEmptyReadonlyArray(answered)) return 0;

  const closed = yield* db.followUp.updateMany({
    where: { id: { in: Array.map(answered, ({ id }) => id) }, status: "pending" },
    data: { status: "answered", closedAt: new Date(nowMs) },
  });

  return closed.count;
});
