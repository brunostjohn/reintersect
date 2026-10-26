import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { counterpartOverdueSignals } from "#activity/signals/dmExtras";
import { settleCounterpartNudges } from "./counterpartNudges";

const FIRST_DUE = new Date("2026-10-03T00:00:00.000Z");

const SECOND_DUE = new Date("2026-10-10T00:00:00.000Z");

const seedTheirPromise = Effect.gen(function* () {
  const db = yield* PrismaService;

  const call = yield* db.call.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdById: FABIA_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      shareToken: createId(),
      roomName: createId(),
      status: "ended",
      startedAt: new Date("2026-09-29T10:00:00.000Z"),
    },
    select: { id: true },
  });
  const memoryId = createId();

  yield* db.agentMemory.create({
    data: {
      id: memoryId,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "commitment",
      text: "Alex (Northwind) will send the SOC 2 Type II report",
      contentHash: memoryId,
      tag: COUNTERPART_PROMISE_TAG,
      dueAt: FIRST_DUE,
      provenance: {
        create: {
          sourceKind: "call",
          sourceKey: `call:${call.id}:v1:s4`,
          callId: call.id,
          callTranscriptVersion: 1,
          callSegmentSeq: 4,
          observedAt: new Date("2026-09-29T10:00:00.000Z"),
        },
      },
    },
  });

  return { callId: call.id, memoryId };
});

interface OverdueAlertOptions {
  readonly callId: string;
  readonly memoryId: string;
}

const alertOverdue = ({ callId, memoryId }: OverdueAlertOptions) =>
  Effect.flatMap(
    counterpartOverdueSignals({
      payload: { callId, memoryId },
      context: {},
      memberIds: [FABIA_MEMBER_ID],
    }),
    recordNotificationSignals,
  );

const fabiasRequests = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem
      .findUniqueOrThrow({
        where: {
          memberId_subjectKey: { memberId: FABIA_MEMBER_ID, subjectKey: `promise:${memoryId}` },
        },
        select: { openRequests: true },
      })
      .pipe(
        Effect.map(({ openRequests }) =>
          (openRequests as ReadonlyArray<{ readonly identity: string }>).map(
            ({ identity }) => identity,
          ),
        ),
      ),
  );

describe("counterpart promise nudges", () => {
  it.effect(
    "asks again for a later overdue alert once the first nudge is settled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const promise = yield* seedTheirPromise;

        yield* alertOverdue(promise);
        const asked = yield* fabiasRequests(promise.memoryId);

        yield* settleCounterpartNudges({ memoryId: promise.memoryId, actorId: FABIA_MEMBER_ID });
        yield* alertOverdue(promise);
        const retried = yield* fabiasRequests(promise.memoryId);

        yield* db.agentMemory.update({
          where: { id: promise.memoryId },
          data: { dueAt: SECOND_DUE },
        });
        yield* alertOverdue(promise);

        expect(asked).toEqual([`memory:${promise.memoryId}:nudge:${FIRST_DUE.getTime()}`]);
        expect(retried).toEqual([]);
        expect(yield* fabiasRequests(promise.memoryId)).toEqual([
          `memory:${promise.memoryId}:nudge:${SECOND_DUE.getTime()}`,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
