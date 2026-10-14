import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runZQL } from "#__test__/index";
import { NOTIFICATIONS_TOUCHING_MY_WORK_LIMIT, notificationQueries } from "#queries/notifications";

const PAGE = { dir: "backward", limit: 500, start: null } as const;

const seededOrder = (rows: ReadonlyArray<{ readonly id: string }>, seeded: ReadonlyArray<string>) =>
  rows.map(({ id }) => id).filter((id) => seeded.includes(id));

interface NotificationSeed {
  readonly createdAt?: Date;
  readonly isArchived?: boolean;
  readonly isRead?: boolean;
  readonly memberId?: string;
  readonly relevance: number | null;
}

const seedNotification = Effect.fn("test.seedNotification")(function* ({
  createdAt = new Date("2026-09-10T10:00:00.000Z"),
  isArchived = false,
  isRead = false,
  memberId = BRUNO_MEMBER_ID,
  relevance,
}: NotificationSeed) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.notification.create({
    data: {
      id,
      memberId,
      body: "A conversation started",
      createdAt,
      data: {},
      isArchived,
      isRead,
      notificationType: "new-circle-post",
      relevance,
    },
  });

  return id;
});

const touchingMyWork = (isArchived?: boolean) =>
  runZQL(notificationQueries.touchingMyWork.fn({ args: { isArchived }, ctx: BRUNO_CTX }));

const paginated = (args: { isArchived?: boolean; isRead?: boolean }) =>
  runZQL(notificationQueries.paginated.fn({ args: { ...args, ...PAGE }, ctx: BRUNO_CTX }));

describe("notifications.touchingMyWork", () => {
  it.effect(
    "returns every unread scored row newest first so the leading run keeps its own dates",
    () =>
      Effect.gen(function* () {
        const oldest = yield* seedNotification({
          relevance: 0.9,
          createdAt: new Date("2026-09-08T10:00:00.000Z"),
        });
        const middle = yield* seedNotification({
          relevance: 0.35,
          createdAt: new Date("2026-09-09T10:00:00.000Z"),
        });
        const newest = yield* seedNotification({
          relevance: 0.4,
          createdAt: new Date("2026-09-11T10:00:00.000Z"),
        });
        yield* seedNotification({ memberId: AUSTIN_MEMBER_ID, relevance: 1 });

        const rows = yield* touchingMyWork();

        expect(rows.map(({ id }) => id)).toStrictEqual([newest, middle, oldest]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes rows below the threshold, unscored rows, read rows, and archived rows",
    () =>
      Effect.gen(function* () {
        const kept = yield* seedNotification({ relevance: 0.34 });
        yield* seedNotification({ relevance: 0.33 });
        yield* seedNotification({ relevance: null });
        yield* seedNotification({ relevance: 0.9, isRead: true });
        yield* seedNotification({ relevance: 0.9, isArchived: true });

        const rows = yield* touchingMyWork();

        expect(rows.map(({ id }) => id)).toStrictEqual([kept]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leads the archived view with the archived scored rows",
    () =>
      Effect.gen(function* () {
        yield* seedNotification({ relevance: 0.9 });
        const archived = yield* seedNotification({ relevance: 0.9, isArchived: true });

        const rows = yield* touchingMyWork(true);

        expect(rows.map(({ id }) => id)).toStrictEqual([archived]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "caps the leading run at the newest rows",
    () =>
      Effect.gen(function* () {
        const start = Date.parse("2026-09-01T10:00:00.000Z");
        const seeded = yield* Effect.forEach(
          Array.from({ length: NOTIFICATIONS_TOUCHING_MY_WORK_LIMIT + 2 }, (_, index) => index),
          (index) =>
            seedNotification({ relevance: 0.9, createdAt: new Date(start + index * 60_000) }),
        );

        const rows = yield* touchingMyWork();

        expect(rows.map(({ id }) => id)).toStrictEqual(seeded.slice(2).reverse());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("notifications.paginated", () => {
  it.effect(
    "keeps unscored rows, which a nullable relevance column must never drop",
    () =>
      Effect.gen(function* () {
        const unscored = yield* seedNotification({ relevance: null });
        const belowThreshold = yield* seedNotification({
          relevance: 0.33,
          createdAt: new Date("2026-09-09T10:00:00.000Z"),
        });

        const rows = yield* paginated({ isRead: true });

        expect(seededOrder(rows, [unscored, belowThreshold])).toStrictEqual([
          unscored,
          belowThreshold,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "partitions the inbox with the leading run and leaves read scored rows in place",
    () =>
      Effect.gen(function* () {
        const leading = yield* seedNotification({
          relevance: 0.9,
          createdAt: new Date("2026-09-11T10:00:00.000Z"),
        });
        const readAndScored = yield* seedNotification({
          relevance: 0.9,
          isRead: true,
          createdAt: new Date("2026-09-10T10:00:00.000Z"),
        });
        const unscored = yield* seedNotification({
          relevance: null,
          createdAt: new Date("2026-09-09T10:00:00.000Z"),
        });

        const lead = yield* touchingMyWork();
        const rest = yield* paginated({ isRead: true });

        expect(lead.map(({ id }) => id)).toStrictEqual([leading]);
        expect(seededOrder(rest, [leading, readAndScored, unscored])).toStrictEqual([
          readAndScored,
          unscored,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "partitions the unread view the same way",
    () =>
      Effect.gen(function* () {
        const leading = yield* seedNotification({ relevance: 0.9 });
        const unscored = yield* seedNotification({
          relevance: null,
          createdAt: new Date("2026-09-09T10:00:00.000Z"),
        });
        yield* seedNotification({ relevance: 0.9, isRead: true });

        const lead = yield* touchingMyWork();
        const rest = yield* paginated({});

        expect(lead.map(({ id }) => id)).toStrictEqual([leading]);
        expect(seededOrder(rest, [leading, unscored])).toStrictEqual([unscored]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "partitions the archived view the same way",
    () =>
      Effect.gen(function* () {
        const leading = yield* seedNotification({ relevance: 0.9, isArchived: true });
        const unscored = yield* seedNotification({
          relevance: null,
          isArchived: true,
          createdAt: new Date("2026-09-09T10:00:00.000Z"),
        });
        yield* seedNotification({ relevance: 0.9 });

        const lead = yield* touchingMyWork(true);
        const rest = yield* paginated({ isArchived: true, isRead: true });

        expect(lead.map(({ id }) => id)).toStrictEqual([leading]);
        expect(seededOrder(rest, [leading, unscored])).toStrictEqual([unscored]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("notifications.badge", () => {
  it.effect("returns only the member's active unread notifications", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.notification.deleteMany({
        where: { memberId: { in: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID] } },
      });
      yield* db.notification.createMany({
        data: [
          ...Array.from({ length: 101 }, (_, index) => ({
            body: `Visible ${index}`,
            createdAt: new Date(index * 1000),
            data: {},
            id: `notification-visible-${index.toString().padStart(3, "0")}`,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "test",
            tags: [],
          })),
          {
            body: "Read",
            data: {},
            id: "notification-read",
            isRead: true,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "test",
            tags: [],
          },
          {
            body: "Archived",
            data: {},
            id: "notification-archived",
            isArchived: true,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "test",
            tags: [],
          },
          {
            body: "Snoozed",
            data: {},
            id: "notification-snoozed",
            isSnoozed: true,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "test",
            tags: [],
          },
          {
            body: "Another member",
            data: {},
            id: "notification-other-member",
            memberId: FABIA_MEMBER_ID,
            notificationType: "test",
            tags: [],
          },
        ],
      });

      const notifications = yield* runZQL(
        notificationQueries.badge.fn({
          args: { isArchived: false },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }),
      );

      expect(notifications).toHaveLength(100);
      expect(notifications[0]?.id).toBe("notification-visible-100");
      expect(notifications.at(-1)?.id).toBe("notification-visible-001");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
