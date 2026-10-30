import type { PromiseRow } from "./write.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { counterpartsWithout, promiseSourceKey, writePromises } from "./write.ts";

const DUE_AT = new Date("2026-10-16T17:00:00.000Z");

const DM_PROMISE: PromiseRow = {
  organizationId: REINTERSECT_ORG_ID,
  ownerMemberId: FABIA_MEMBER_ID,
  counterpartMemberIds: [BRUNO_MEMBER_ID],
  text: "Send Bruno the venue shortlist",
  dueAt: Option.some(DUE_AT),
  source: "dm",
  sourceKey: promiseSourceKey("dm", "dm-commitment", 0),
  dmMessageId: "dm-commitment",
  chatMessageId: null,
  callId: null,
  teamId: null,
  postId: null,
  pairMemberAId: BRUNO_MEMBER_ID,
  pairMemberBId: FABIA_MEMBER_ID,
  confidence: 0.92,
  probable: false,
  taskLogId: "task-dm",
};

const CIRCLE_PROMISE: PromiseRow = {
  organizationId: REINTERSECT_ORG_ID,
  ownerMemberId: BRUNO_MEMBER_ID,
  counterpartMemberIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
  text: "Review the pricing copy",
  dueAt: Option.none(),
  source: "circleChat",
  sourceKey: promiseSourceKey("circleChat", "chat-commitment", 0),
  dmMessageId: null,
  chatMessageId: null,
  callId: null,
  teamId: ALL_HANDS_TEAM_ID,
  postId: null,
  pairMemberAId: null,
  pairMemberBId: null,
  confidence: 0.81,
  probable: true,
  taskLogId: "task-circle",
};

const testLayer = createAllDbsLayer({ seed: true });

const detectedEvents = Effect.map(
  Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents),
  (events) => Array.filter(events, ({ event }) => event === "promise_detected"),
);

describe("writePromises", () => {
  it.effect(
    "stores each promise with its counterparts once and reports it to the owner once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.memberChatMessage.create({
          data: {
            id: "dm-commitment",
            fromMemberId: FABIA_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            content: textDocument("I'll send you the venue shortlist by Friday"),
          },
        });

        const firstBatch = yield* writePromises([DM_PROMISE]);
        const secondBatch = yield* writePromises([DM_PROMISE, CIRCLE_PROMISE]);
        const [dmPromise] = firstBatch;
        const [circlePromise] = secondBatch;
        const promiseIds = Array.map([...firstBatch, ...secondBatch], ({ id }) => id);

        expect(Array.map(secondBatch, ({ sourceKey }) => sourceKey)).toStrictEqual([
          CIRCLE_PROMISE.sourceKey,
        ]);
        expect(
          yield* db.memberPromise.findMany({
            where: { sourceKey: { in: [DM_PROMISE.sourceKey, CIRCLE_PROMISE.sourceKey] } },
            select: {
              id: true,
              ownerMemberId: true,
              text: true,
              dueAt: true,
              source: true,
              status: true,
              dmMessageId: true,
              teamId: true,
              pairMemberAId: true,
              pairMemberBId: true,
              probable: true,
              extractorVersion: true,
            },
            orderBy: { source: "asc" },
          }),
        ).toEqual([
          {
            id: dmPromise?.id,
            ownerMemberId: FABIA_MEMBER_ID,
            text: "Send Bruno the venue shortlist",
            dueAt: DUE_AT,
            source: "dm",
            status: "open",
            dmMessageId: "dm-commitment",
            teamId: null,
            pairMemberAId: BRUNO_MEMBER_ID,
            pairMemberBId: FABIA_MEMBER_ID,
            probable: false,
            extractorVersion: PROMISE_PROMPT_VERSION,
          },
          {
            id: circlePromise?.id,
            ownerMemberId: BRUNO_MEMBER_ID,
            text: "Review the pricing copy",
            dueAt: null,
            source: "circleChat",
            status: "open",
            dmMessageId: null,
            teamId: ALL_HANDS_TEAM_ID,
            pairMemberAId: null,
            pairMemberBId: null,
            probable: true,
            extractorVersion: PROMISE_PROMPT_VERSION,
          },
        ]);

        const counterparts = yield* db.memberPromiseCounterpart.findMany({
          where: { promiseId: { in: promiseIds } },
          select: { promiseId: true, memberId: true },
        });

        expect(counterparts).toHaveLength(3);
        expect(counterparts).toEqual(
          expect.arrayContaining([
            { promiseId: dmPromise?.id, memberId: BRUNO_MEMBER_ID },
            { promiseId: circlePromise?.id, memberId: FABIA_MEMBER_ID },
            { promiseId: circlePromise?.id, memberId: AUSTIN_MEMBER_ID },
          ]),
        );

        const detected = yield* detectedEvents;

        expect(detected).toHaveLength(2);
        expect(detected).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "promise_detected",
              distinctId: FABIA_USER_ID,
              properties: expect.objectContaining({
                promise_id: dmPromise?.id,
                source: "dm",
                has_due: true,
                member_id: FABIA_MEMBER_ID,
                workspace_id: REINTERSECT_ORG_ID,
              }),
            }),
            expect.objectContaining({
              event: "promise_detected",
              distinctId: BRUNO_USER_ID,
              properties: expect.objectContaining({
                promise_id: circlePromise?.id,
                source: "circleChat",
                has_due: false,
              }),
            }),
          ]),
        );

        expect(
          yield* db.memberPromiseEvent.findMany({
            where: { promiseId: { in: promiseIds } },
            select: {
              promiseId: true,
              kind: true,
              byReintersect: true,
              source: true,
              teamId: true,
              sourceKey: true,
              lineMessageId: true,
              ownerMemberId: true,
              counterpartMemberIds: true,
              text: true,
              dueAt: true,
              confidence: true,
              taskLogId: true,
            },
            orderBy: { source: "asc" },
          }),
        ).toEqual([
          {
            promiseId: dmPromise?.id,
            kind: "created",
            byReintersect: true,
            source: "dm",
            teamId: null,
            sourceKey: DM_PROMISE.sourceKey,
            lineMessageId: "dm-commitment",
            ownerMemberId: FABIA_MEMBER_ID,
            counterpartMemberIds: [BRUNO_MEMBER_ID],
            text: "Send Bruno the venue shortlist",
            dueAt: DUE_AT,
            confidence: 0.92,
            taskLogId: "task-dm",
          },
          {
            promiseId: circlePromise?.id,
            kind: "created",
            byReintersect: true,
            source: "circleChat",
            teamId: ALL_HANDS_TEAM_ID,
            sourceKey: CIRCLE_PROMISE.sourceKey,
            lineMessageId: null,
            ownerMemberId: BRUNO_MEMBER_ID,
            counterpartMemberIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
            text: "Review the pricing copy",
            dueAt: null,
            confidence: 0.81,
            taskLogId: "task-circle",
          },
        ]);

        expect(yield* writePromises([DM_PROMISE, CIRCLE_PROMISE])).toStrictEqual([]);
        expect(yield* detectedEvents).toHaveLength(2);
        expect(
          yield* db.memberPromiseEvent.count({ where: { promiseId: { in: promiseIds } } }),
        ).toBe(2);
        expect(
          yield* db.memberPromiseCounterpart.count({ where: { promiseId: { in: promiseIds } } }),
        ).toBe(3);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing for an empty batch",
    () =>
      Effect.gen(function* () {
        expect(yield* writePromises([])).toStrictEqual([]);
        expect(yield* detectedEvents).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks only a promise read from imported history as from_history",
    () =>
      Effect.gen(function* () {
        yield* writePromises([{ ...CIRCLE_PROMISE, fromHistory: true }]);
        yield* writePromises([
          { ...CIRCLE_PROMISE, sourceKey: promiseSourceKey("circleChat", "chat-live", 0) },
        ]);

        expect(
          Array.map(yield* detectedEvents, ({ properties }) => properties?.from_history),
        ).toStrictEqual([true, undefined]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("counterpartsWithout", () => {
  it("drops the owner and repeats", () => {
    expect(
      counterpartsWithout(BRUNO_MEMBER_ID, [
        FABIA_MEMBER_ID,
        BRUNO_MEMBER_ID,
        FABIA_MEMBER_ID,
        AUSTIN_MEMBER_ID,
      ]),
    ).toStrictEqual([FABIA_MEMBER_ID, AUSTIN_MEMBER_ID]);
  });
});
