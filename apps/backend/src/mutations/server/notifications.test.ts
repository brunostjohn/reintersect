import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { createServerTestLayer, runMutator } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { notificationsServerMutators } from "#mutations/server/notifications";

describe("[zero.server] notifications.markReadByReadKey", () => {
  it.effect(
    "marks only current member notifications whose readKeys contain the requested key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const readKey = NotificationKeys.post("post-id");
        const otherReadKey = NotificationKeys.post("other-post-id");
        const notificationIds = {
          alreadyRead: "already-read-notification",
          archived: "archived-notification",
          matching: "matching-notification",
          nonMatching: "non-matching-notification",
          otherMember: "other-member-notification",
          snoozed: "snoozed-notification",
        };

        yield* db.notification.createMany({
          data: [
            {
              activeEpisodeGroupId: "post-id",
              id: notificationIds.matching,
              memberId: BRUNO_MEMBER_ID,
              body: "Matching notification",
              isRead: false,
              isArchived: false,
              isSnoozed: false,
              readKeys: [readKey],
              data: {},
              notificationType: "test",
            },
            {
              id: notificationIds.nonMatching,
              memberId: BRUNO_MEMBER_ID,
              body: "Non-matching notification",
              isRead: false,
              isArchived: false,
              isSnoozed: false,
              readKeys: [otherReadKey],
              data: {},
              notificationType: "test",
            },
            {
              id: notificationIds.otherMember,
              memberId: FABIA_MEMBER_ID,
              body: "Other member notification",
              isRead: false,
              isArchived: false,
              isSnoozed: false,
              readKeys: [readKey],
              data: {},
              notificationType: "test",
            },
            {
              id: notificationIds.archived,
              memberId: BRUNO_MEMBER_ID,
              body: "Archived notification",
              isRead: false,
              isArchived: true,
              isSnoozed: false,
              readKeys: [readKey],
              data: {},
              notificationType: "test",
            },
            {
              id: notificationIds.snoozed,
              memberId: BRUNO_MEMBER_ID,
              body: "Snoozed notification",
              isRead: false,
              isArchived: false,
              isSnoozed: true,
              readKeys: [readKey],
              data: {},
              notificationType: "test",
            },
            {
              id: notificationIds.alreadyRead,
              memberId: BRUNO_MEMBER_ID,
              body: "Already read notification",
              isRead: true,
              readAt: new Date("2026-06-02T19:34:11.924Z"),
              isArchived: false,
              isSnoozed: false,
              readKeys: [readKey],
              data: {},
              notificationType: "test",
            },
          ],
        });

        const result = yield* runInServerTransaction(
          notificationsServerMutators.markReadByReadKey.effect({
            args: { readKey },
            ctx: {
              memberId: BRUNO_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: BRUNO_USER_ID,
            },
          }),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const notifications = yield* db.notification.findMany({
          where: {
            id: {
              in: Object.values(notificationIds),
            },
          },
        });
        const byId = new Map(notifications.map((notification) => [notification.id, notification]));

        expect(byId.get(notificationIds.matching)?.isRead).toBe(true);
        expect(byId.get(notificationIds.matching)?.readAt).toBeInstanceOf(Date);
        expect(byId.get(notificationIds.matching)?.activeEpisodeGroupId).toBeNull();
        expect(byId.get(notificationIds.nonMatching)?.isRead).toBe(false);
        expect(byId.get(notificationIds.otherMember)?.isRead).toBe(false);
        expect(byId.get(notificationIds.archived)?.isRead).toBe(false);
        expect(byId.get(notificationIds.snoozed)?.isRead).toBe(false);
        expect(byId.get(notificationIds.alreadyRead)?.readAt?.toISOString()).toBe(
          "2026-06-02T19:34:11.924Z",
        );

        const backgroundJobs = yield* BackgroundJobsTest;
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "queue-push-notification-dismissals",
            payload: {
              userId: BRUNO_USER_ID,
              ids: [notificationIds.matching],
            },
          }),
        );

        yield* runInServerTransaction(
          notificationsServerMutators.markReadByReadKey.effect({
            args: { readKey },
            ctx: {
              memberId: BRUNO_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: BRUNO_USER_ID,
            },
          }),
        );
        expect(yield* backgroundJobs.getScheduledJobs).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("[zero.server] notifications.markReadByDeleteKey", () => {
  it.effect(
    "marks matching notifications and schedules their push dismissals",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const deleteKey = NotificationKeys.team("team-id");
        const matching = yield* db.notification.create({
          data: {
            activeEpisodeGroupId: "team-id",
            memberId: BRUNO_MEMBER_ID,
            body: "Matching notification",
            isRead: false,
            isArchived: false,
            isSnoozed: false,
            deleteKeys: [deleteKey],
            data: {},
            notificationType: "test",
          },
        });
        const nonMatching = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Non-matching notification",
            isRead: false,
            isArchived: false,
            isSnoozed: false,
            deleteKeys: [NotificationKeys.team("other-team-id")],
            data: {},
            notificationType: "test",
          },
        });

        yield* notificationsServerMutators.markReadByDeleteKey.effect({
          args: { deleteKey },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.notification.findMany({
            where: { id: { in: [matching.id, nonMatching.id] } },
            orderBy: { id: "asc" },
            select: { activeEpisodeGroupId: true, id: true, isRead: true },
          }),
        ).toEqual(
          [
            { activeEpisodeGroupId: null, id: matching.id, isRead: true },
            { activeEpisodeGroupId: null, id: nonMatching.id, isRead: false },
          ].sort((left, right) => left.id.localeCompare(right.id)),
        );
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "queue-push-notification-dismissals",
            payload: { userId: BRUNO_USER_ID, ids: [matching.id] },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("[zero.server] notifications push dismissal scheduling", () => {
  it.effect(
    "schedules dismissal only when marking a notification read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const notification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Read status notification",
            isRead: false,
            data: {},
            notificationType: "test",
          },
        });
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* runMutator(notificationsServerMutators.changeReadStatus, {
          args: { id: notification.id, isRead: true },
          ctx,
        });
        yield* runMutator(notificationsServerMutators.changeReadStatus, {
          args: { id: notification.id, isRead: false },
          ctx,
        });

        expect(yield* backgroundJobs.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "queue-push-notification-dismissals",
            payload: { userId: BRUNO_USER_ID, ids: [notification.id] },
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "schedules dismissal only when archiving a notification",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const notification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Archive status notification",
            data: {},
            notificationType: "test",
          },
        });
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* runMutator(notificationsServerMutators.changeArchivedStatus, {
          args: { id: notification.id, isArchived: true },
          ctx,
        });
        yield* runMutator(notificationsServerMutators.changeArchivedStatus, {
          args: { id: notification.id, isArchived: false },
          ctx,
        });

        expect(yield* backgroundJobs.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "queue-push-notification-dismissals",
            payload: { userId: BRUNO_USER_ID, ids: [notification.id] },
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
