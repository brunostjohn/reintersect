import type { ActivitySignal } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Order, TestClock } from "effect";
import { contextOfFacts } from "#activity/signals/conversation";
import { DeleteExpiredNotifications } from "#jobs/deleteExpiredNotifications";
import { EMPTY_ACTIVITY_FACTS } from "./activityFields";
import { deleteMemberNotifications, deleteNotificationsByDeleteKeyForAllMembers } from "./cleanup";
import { createNotifications } from "./util";

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  WebPushTestLayer,
);

const addedTo = (
  circleId: string,
  memberIds: ReadonlyArray<string> = [BRUNO_MEMBER_ID],
): ActivitySignal => ({
  kind: "new-circle-post",
  organizationId: REINTERSECT_ORG_ID,
  context: contextOfFacts({ ...EMPTY_ACTIVITY_FACTS, circleId: Option.some(circleId) }),
  subject: { kind: "conversation", id: `post-${circleId}` },
  occurrenceKey: `circleMember:${circleId}:${BRUNO_MEMBER_ID}:0`,
  actorId: null,
  occurredAt: 0,
  watchingMemberIds: [],
  audience: Array.map(memberIds, (memberId) => ({
    memberId,
    reason: "followingCircle" as const,
    tier: "worthKnowing" as const,
    verb: null,
    target: null,
    readAt: null,
  })),
});

const CONTENT = {
  notificationType: "added-to-circle",
  tags: [],
  deleteKeys: [NotificationKeys.team(ALL_HANDS_TEAM_ID)],
  readKeys: [],
  subject: "You were added to All Hands",
  body: "",
  data: { workflow: "added-to-circle" },
};

const SUBJECT_KEY = `conversation:post-${ALL_HANDS_TEAM_ID}`;

const rowsOf = Effect.flatMap(PrismaService, (db) =>
  db.activityItem.findMany({
    where: { subjectKey: SUBJECT_KEY },
    select: { memberId: true, deletedAt: true, unread: true },
    orderBy: { memberId: "asc" },
  }),
);

const notificationMembers = Effect.flatMap(PrismaService, (db) =>
  Effect.map(
    db.notification.findMany({
      where: { subject: CONTENT.subject },
      select: { memberId: true },
    }),
    Array.map(({ memberId }) => memberId),
  ),
);

const UNREAD_ROWS = Array.map(
  Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string),
  (memberId) => ({ memberId, deletedAt: null, unread: true }),
);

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

  it.effect(
    "writes a row for every member the signal reaches when their notification or push is withheld",
    () =>
      Effect.gen(function* () {
        yield* createNotifications([BRUNO_MEMBER_ID], CONTENT, {
          alertMemberIds: [],
          activitySignals: [addedTo(ALL_HANDS_TEAM_ID, [BRUNO_MEMBER_ID, FABIA_MEMBER_ID])],
        });

        expect(yield* notificationMembers).toEqual([BRUNO_MEMBER_ID]);
        expect(yield* rowsOf).toEqual(UNREAD_ROWS);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps one row when a deduplicated notification is delivered again",
    () =>
      Effect.gen(function* () {
        const deliver = createNotifications(
          [BRUNO_MEMBER_ID],
          { ...CONTENT, deduplicationKey: "added-to-circle:all-hands" },
          { deferDelivery: true, activitySignals: [addedTo(ALL_HANDS_TEAM_ID)] },
        );

        yield* deliver;
        yield* deliver;

        expect(yield* notificationMembers).toEqual([BRUNO_MEMBER_ID]);
        expect(yield* rowsOf).toEqual([
          { memberId: BRUNO_MEMBER_ID, deletedAt: null, unread: true },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the rows when their notifications are removed by key, by member or by expiry",
    () =>
      Effect.gen(function* () {
        const notify = createNotifications([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], CONTENT, {
          deferDelivery: true,
          activitySignals: [addedTo(ALL_HANDS_TEAM_ID, [BRUNO_MEMBER_ID, FABIA_MEMBER_ID])],
        });

        yield* notify;
        yield* deleteNotificationsByDeleteKeyForAllMembers(
          NotificationKeys.team(ALL_HANDS_TEAM_ID),
        );
        yield* notify;
        yield* deleteMemberNotifications(BRUNO_MEMBER_ID, new Date(Date.UTC(2100, 0, 1)));
        yield* TestClock.setTime(Date.UTC(2100, 0, 1));
        yield* DeleteExpiredNotifications.run({}, Option.none());

        expect(yield* notificationMembers).toEqual([]);
        expect(yield* rowsOf).toEqual(UNREAD_ROWS);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
