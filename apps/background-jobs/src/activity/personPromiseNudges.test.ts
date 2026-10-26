import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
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
import { externalPromiseOverdueSignals } from "#activity/signals/dmExtras";
import { settlePersonPromiseNudges } from "./personPromiseNudges";

const DUE_AT = new Date("2026-10-03T00:00:00.000Z");

const seedOverduePromise = Effect.gen(function* () {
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
    },
    select: { id: true },
  });
  const person = yield* db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "external",
      name: "Alex Northwind",
      normalizedName: "alex northwind",
    },
    select: { id: true },
  });
  const promise = yield* db.personPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      personId: person.id,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      callId: call.id,
      owedToMemberId: FABIA_MEMBER_ID,
      text: "Send the SOC 2 Type II report",
      dueAt: DUE_AT,
      source: "call",
      sourceKey: createId(),
    },
    select: { id: true, callId: true, postId: true },
  });

  return { callId: call.id, promise };
});

const fabiasCallRow = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: { memberId_subjectKey: { memberId: FABIA_MEMBER_ID, subjectKey: `call:${callId}` } },
      select: { hasOpenRequest: true, openRequests: true },
    }),
  );

describe("overdue person promises in Activity", () => {
  it.effect(
    "asks the member it was owed to on the call until the promise is resolved",
    () =>
      Effect.gen(function* () {
        const { callId, promise } = yield* seedOverduePromise;

        const signals = yield* externalPromiseOverdueSignals({
          payload: { personPromiseId: promise.id },
          context: {},
          memberIds: [FABIA_MEMBER_ID],
        });

        yield* recordNotificationSignals(signals);
        const asked = yield* fabiasCallRow(callId);

        yield* settlePersonPromiseNudges([promise]);

        expect(signals).toMatchObject([
          {
            kind: "external-promise-overdue",
            subject: { kind: "call", id: callId },
            occurredAt: DUE_AT.getTime(),
            audience: [{ reason: "promiseTheirs", tier: "needsYou", verb: "nudge" }],
          },
        ]);
        expect(asked).toMatchObject({
          hasOpenRequest: true,
          openRequests: [{ identity: `personPromise:${promise.id}:${DUE_AT.getTime()}` }],
        });
        expect((yield* fabiasCallRow(callId)).hasOpenRequest).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
