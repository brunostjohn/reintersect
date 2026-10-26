import type { ActivitySignal } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option } from "effect";
import { contextOfFacts } from "#activity/signals/conversation";
import { EMPTY_ACTIVITY_FACTS } from "./activityFields";
import { createNotifications } from "./util";

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  WebPushTestLayer,
);

const addedTo = (circleId: string): ActivitySignal => ({
  kind: "new-circle-post",
  organizationId: REINTERSECT_ORG_ID,
  context: contextOfFacts({ ...EMPTY_ACTIVITY_FACTS, circleId: Option.some(circleId) }),
  subject: { kind: "conversation", id: `post-${circleId}` },
  occurrenceKey: `circleMember:${circleId}:${BRUNO_MEMBER_ID}:0`,
  actorId: null,
  occurredAt: 0,
  watchingMemberIds: [],
  audience: [
    {
      memberId: BRUNO_MEMBER_ID,
      reason: "followingCircle",
      tier: "worthKnowing",
      verb: null,
      target: null,
      readAt: null,
    },
  ],
});

const notifyBruno = (circleId: string) =>
  createNotifications(
    [BRUNO_MEMBER_ID],
    {
      notificationType: "added-to-circle",
      tags: [],
      deleteKeys: [],
      readKeys: [],
      subject: "You were added to a circle",
      body: "",
      data: { workflow: "added-to-circle" },
    },
    { deferDelivery: true, activitySignals: [addedTo(circleId)] },
  );

const count = Effect.flatMap(PrismaService, (db) =>
  Effect.all({
    notifications: db.notification.count({
      where: { memberId: BRUNO_MEMBER_ID, notificationType: "added-to-circle" },
    }),
    items: db.activityItem.count({
      where: {
        memberId: BRUNO_MEMBER_ID,
        subjectKind: "conversation",
        subjectId: { startsWith: "post-" },
      },
    }),
  }),
);

describe("createNotifications with Activity signals", () => {
  it.effect(
    "writes the notification and its Activity in one transaction",
    () =>
      Effect.gen(function* () {
        const before = yield* count;
        const failed = yield* notifyBruno("missing-circle").pipe(Effect.exit);

        expect(Exit.isFailure(failed)).toBe(true);
        expect(yield* count).toEqual(before);

        yield* notifyBruno(ALL_HANDS_TEAM_ID);

        expect(yield* count).toEqual({
          notifications: before.notifications + 1,
          items: before.items + 1,
        });
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
