import type { AgreedCandidate, WaitingEvidence } from "@reintersect/chat-structuring/status";
import type { SettledAskWrite } from "./apply.ts";
import type { DmAgreement } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Duration, Effect, Layer, Option, TestClock } from "effect";
import { dmWaitingSourceKey } from "#notifications/dmActivity";
import { answerNoReplyFollowUps, applyWaitingSeams, writePairState } from "./apply.ts";
import { loadPairState, pairFromMembers } from "./pair.ts";

const PAIR = pairFromMembers(FABIA_MEMBER_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID);

const FIRST_AT = Date.parse("2026-10-12T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const WAITING_ON_FABIA: ReadonlyArray<WaitingEvidence> = [
  { personId: FABIA_MEMBER_ID, messageIds: ["dm-question"] },
];

const PROPOSAL: AgreedCandidate = {
  proposalId: "dm-proposal",
  proposerId: BRUNO_MEMBER_ID,
  implied: false,
  supporters: [FABIA_MEMBER_ID],
  evidenceMessageIds: ["dm-proposal", "dm-accept"],
  reactionSupporters: [],
  disputed: false,
};

const AGREEMENT: DmAgreement = {
  candidate: PROPOSAL,
  statement: "Ship the pricing page on Tuesday",
  evidenceMessageIds: ["dm-proposal", "dm-accept"],
};

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const testLayer = createAllDbsLayer({ seed: true });

const PAIR_WHERE = {
  memberAId_memberBId: { memberAId: PAIR.memberAId, memberBId: PAIR.memberBId },
};

const pairRow = Effect.flatMap(PrismaService, (db) =>
  db.dmPairState.findUniqueOrThrow({ where: PAIR_WHERE }),
);

interface WriteOptions {
  readonly evidence: ReadonlyArray<WaitingEvidence>;
  readonly nowMs: number;
  readonly agreement?: Option.Option<DmAgreement>;
  readonly settledAsk?: Option.Option<SettledAskWrite>;
}

const write = Effect.fn("test.writePairState")(function* ({
  evidence,
  nowMs,
  agreement = Option.none(),
  settledAsk = Option.none(),
}: WriteOptions) {
  const previous = yield* loadPairState(PAIR);

  yield* writePairState({
    pair: PAIR,
    previous,
    evidence,
    agreement,
    settledAsk,
    run: { requestKey: `run-${nowMs}`, settledTaskLogId: null, messageIds: ["dm-question"] },
    nowMs,
  });
});

interface DmSeed {
  readonly id: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly text: string;
  readonly atMs: number;
}

const seedDm = Effect.fn("test.seedDm")(function* ({
  id,
  fromMemberId,
  toMemberId,
  text,
  atMs,
}: DmSeed) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.create({
    data: { id, fromMemberId, toMemberId, content: textDocument(text), createdAt: new Date(atMs) },
  });
});

interface FollowUpSeed {
  readonly id: string;
  readonly memberId: string;
  readonly partnerMemberId: string;
  readonly kind: "noReplyBy" | "remindMe";
  readonly dmMessageId: string;
}

const seedFollowUp = Effect.fn("test.seedFollowUp")(function* ({
  id,
  memberId,
  partnerMemberId,
  kind,
  dmMessageId,
}: FollowUpSeed) {
  const db = yield* PrismaService;

  yield* db.followUp.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      memberId,
      partnerMemberId,
      kind,
      dmMessageId,
      dueAt: new Date(FIRST_AT + 60 * MINUTE),
    },
  });
});

const dmItemsFor = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({ where: { memberId, subjectKind: "dm" } }),
  );

describe("writePairState", () => {
  it.effect(
    "keeps one row for the sorted pair and holds waitingSince while someone still owes a reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* write({ evidence: WAITING_ON_FABIA, nowMs: FIRST_AT });

        expect(yield* pairRow).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          memberAId: BRUNO_MEMBER_ID,
          memberBId: FABIA_MEMBER_ID,
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingEvidenceMessageIds: ["dm-question"],
          waitingSince: new Date(FIRST_AT),
          structuredAt: new Date(FIRST_AT),
          agreedMessageId: null,
          agreedAt: null,
          settledAskAt: null,
          settledHeardThroughAt: null,
          revision: 1,
        });

        yield* write({ evidence: WAITING_ON_FABIA, nowMs: FIRST_AT + 10 * MINUTE });

        expect(yield* pairRow).toMatchObject({
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingSince: new Date(FIRST_AT),
          structuredAt: new Date(FIRST_AT + 10 * MINUTE),
          revision: 2,
        });

        yield* write({ evidence: [], nowMs: FIRST_AT + 20 * MINUTE });

        expect(yield* pairRow).toMatchObject({
          waitingOnMemberIds: [],
          waitingEvidenceMessageIds: [],
          waitingSince: null,
          structuredAt: new Date(FIRST_AT + 20 * MINUTE),
          revision: 3,
        });
        expect(
          yield* db.dmPairState.count({
            where: {
              OR: [
                { memberAId: BRUNO_MEMBER_ID, memberBId: FABIA_MEMBER_ID },
                { memberAId: FABIA_MEMBER_ID, memberBId: BRUNO_MEMBER_ID },
              ],
            },
          }),
        ).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes the agreement and the settled check only when the run produced them",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* write({
          evidence: [],
          nowMs: FIRST_AT,
          agreement: Option.some(AGREEMENT),
          settledAsk: Option.some({ atMs: FIRST_AT, heardThroughMs: FIRST_AT - MINUTE }),
        });

        expect(yield* pairRow).toMatchObject({
          agreedMessageId: "dm-proposal",
          agreedStatement: "Ship the pricing page on Tuesday",
          agreedEvidenceMessageIds: ["dm-proposal", "dm-accept"],
          agreedAt: new Date(FIRST_AT),
          agreedClearedAt: null,
          settledAskAt: new Date(FIRST_AT),
          settledHeardThroughAt: new Date(FIRST_AT - MINUTE),
          revision: 1,
        });

        const snapshot = yield* loadPairState(PAIR);

        expect(snapshot).toMatchObject({
          agreedMessageId: "dm-proposal",
          agreedAtMs: FIRST_AT,
          revision: 1,
        });
        expect(snapshot.agreedClearedAtMs).toStrictEqual(Option.none());
        expect(snapshot.settledAskAtMs).toStrictEqual(Option.some(FIRST_AT));
        expect(snapshot.settledHeardThroughMs).toStrictEqual(Option.some(FIRST_AT - MINUTE));

        yield* write({ evidence: WAITING_ON_FABIA, nowMs: FIRST_AT + 10 * MINUTE });

        expect(yield* pairRow).toMatchObject({
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          agreedMessageId: "dm-proposal",
          agreedAt: new Date(FIRST_AT),
          settledAskAt: new Date(FIRST_AT),
          settledHeardThroughAt: new Date(FIRST_AT - MINUTE),
          revision: 2,
        });

        yield* db.dmPairState.update({
          where: PAIR_WHERE,
          data: { agreedClearedAt: new Date(FIRST_AT + 15 * MINUTE) },
        });
        yield* write({
          evidence: [],
          nowMs: FIRST_AT + 20 * MINUTE,
          agreement: Option.some(AGREEMENT),
        });

        expect(yield* pairRow).toMatchObject({
          agreedAt: new Date(FIRST_AT + 20 * MINUTE),
          agreedClearedAt: null,
          settledAskAt: new Date(FIRST_AT),
          revision: 3,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a snapshot of every run instead of only the newest state",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* write({
          evidence: [],
          nowMs: FIRST_AT,
          agreement: Option.some(AGREEMENT),
          settledAsk: Option.some({ atMs: FIRST_AT, heardThroughMs: FIRST_AT - MINUTE }),
        });
        yield* write({ evidence: WAITING_ON_FABIA, nowMs: FIRST_AT + 10 * MINUTE });

        const runs = yield* db.dmPairStateRun.findMany({
          where: { memberAId: PAIR.memberAId, memberBId: PAIR.memberBId },
          orderBy: { revision: "asc" },
        });

        expect(runs).toMatchObject([
          {
            organizationId: REINTERSECT_ORG_ID,
            revision: 1,
            source: "machine",
            actorMemberId: null,
            requestKey: `run-${FIRST_AT}`,
            messageIds: ["dm-question"],
            waitingOnMemberIds: [],
            agreedMessageId: "dm-proposal",
            agreedStatement: "Ship the pricing page on Tuesday",
            settledAskAt: new Date(FIRST_AT),
          },
          {
            revision: 2,
            requestKey: `run-${FIRST_AT + 10 * MINUTE}`,
            waitingOnMemberIds: [FABIA_MEMBER_ID],
            waitingEvidenceMessageIds: ["dm-question"],
            agreedMessageId: "dm-proposal",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("answerNoReplyFollowUps", () => {
  it.effect(
    "closes a no-reply follow-up only once the partner replied after the followed message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDm({
          id: "dm-question",
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          text: "Which venue did you book for the offsite?",
          atMs: FIRST_AT,
        });
        yield* seedDm({
          id: "dm-answer",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          text: "The one by the river",
          atMs: FIRST_AT + 5 * MINUTE,
        });
        yield* seedFollowUp({
          id: "fu-bruno-no-reply",
          memberId: BRUNO_MEMBER_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          kind: "noReplyBy",
          dmMessageId: "dm-question",
        });
        yield* seedFollowUp({
          id: "fu-bruno-remind-me",
          memberId: BRUNO_MEMBER_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          kind: "remindMe",
          dmMessageId: "dm-question",
        });
        yield* seedFollowUp({
          id: "fu-fabia-no-reply",
          memberId: FABIA_MEMBER_ID,
          partnerMemberId: BRUNO_MEMBER_ID,
          kind: "noReplyBy",
          dmMessageId: "dm-answer",
        });

        expect(yield* answerNoReplyFollowUps({ pair: PAIR, nowMs: FIRST_AT + 10 * MINUTE })).toBe(
          1,
        );
        expect(
          yield* db.followUp.findMany({
            select: { id: true, status: true, closedAt: true },
            orderBy: { id: "asc" },
          }),
        ).toEqual([
          {
            id: "fu-bruno-no-reply",
            status: "answered",
            closedAt: new Date(FIRST_AT + 10 * MINUTE),
          },
          { id: "fu-bruno-remind-me", status: "pending", closedAt: null },
          { id: "fu-fabia-no-reply", status: "pending", closedAt: null },
        ]);
        expect(yield* answerNoReplyFollowUps({ pair: PAIR, nowMs: FIRST_AT + 20 * MINUTE })).toBe(
          0,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("applyWaitingSeams", () => {
  it.effect(
    "promotes the waiting member's DM in Activity and drops it once nothing waits",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(FIRST_AT);
        yield* applyWaitingSeams({
          marks: [
            {
              memberId: FABIA_MEMBER_ID,
              partnerMemberId: BRUNO_MEMBER_ID,
              evidenceMessageId: "dm-question",
            },
          ],
          clears: [],
        });

        expect(yield* dmItemsFor(FABIA_MEMBER_ID)).toMatchObject([
          {
            subjectKey: `dm:${BRUNO_MEMBER_ID}`,
            subjectKind: "dm",
            subjectId: BRUNO_MEMBER_ID,
            tier: "needsYou",
            reason: "waitingOnYou",
            reasonActorId: BRUNO_MEMBER_ID,
            primaryVerb: "reply",
            target: "dm-question",
            state: "new",
            sourceKeys: [dmWaitingSourceKey(BRUNO_MEMBER_ID)],
          },
        ]);
        expect(yield* dmItemsFor(BRUNO_MEMBER_ID)).toStrictEqual([]);

        yield* TestClock.adjust("1 minute");
        yield* applyWaitingSeams({
          marks: [],
          clears: [
            {
              memberId: FABIA_MEMBER_ID,
              partnerMemberId: BRUNO_MEMBER_ID,
              throughAt: Number.MAX_SAFE_INTEGER,
            },
          ],
        });

        expect(yield* dmItemsFor(FABIA_MEMBER_ID)).toMatchObject([
          {
            subjectKey: `dm:${BRUNO_MEMBER_ID}`,
            state: "seen",
            sourceKeys: [],
            tier: "worthKnowing",
          },
        ]);
      }).pipe(Effect.provide(Layer.merge(testLayer, FlagOn))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves Activity alone while circle chat isn't installed",
    () =>
      Effect.gen(function* () {
        yield* applyWaitingSeams({
          marks: [
            {
              memberId: FABIA_MEMBER_ID,
              partnerMemberId: BRUNO_MEMBER_ID,
              evidenceMessageId: "dm-question",
            },
          ],
          clears: [{ memberId: BRUNO_MEMBER_ID, partnerMemberId: FABIA_MEMBER_ID }],
        });

        expect(yield* dmItemsFor(FABIA_MEMBER_ID)).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
