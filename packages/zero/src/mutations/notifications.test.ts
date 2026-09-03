import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { notificationsClientMutators } from "#mutations/index";

describe("[zero.client] notifications.changeReadStatus", () => {
  it.effect(
    "should change read status of own notification",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const notification = yield* db.notification.create({
          data: {
            activeEpisodeGroupId: "post-1",
            memberId: BRUNO_MEMBER_ID,
            body: "Test notification",
            isRead: false,
            isArchived: false,
            data: {},
            notificationType: "test",
          },
        });

        const mutatorResult = yield* runMutator(notificationsClientMutators.changeReadStatus, {
          args: { id: notification.id, isRead: true },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedNotification = yield* db.notification
          .findFirst({
            where: { id: notification.id },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedNotification.isRead).toBe(true);
        expect(updatedNotification.readAt).toBeInstanceOf(Date);
        expect(updatedNotification.activeEpisodeGroupId).toBeNull();

        expect(
          yield* db.notification.create({
            data: {
              activeEpisodeGroupId: "post-1",
              memberId: BRUNO_MEMBER_ID,
              body: "Next episode",
              data: {},
              notificationType: "test",
            },
            select: { activeEpisodeGroupId: true },
          }),
        ).toEqual({ activeEpisodeGroupId: "post-1" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should clear readAt when marking unread",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const notification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Test notification",
            isRead: true,
            readAt: new Date(),
            isArchived: false,
            data: {},
            notificationType: "test",
          },
        });

        const mutatorResult = yield* runMutator(notificationsClientMutators.changeReadStatus, {
          args: { id: notification.id, isRead: false },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedNotification = yield* db.notification
          .findFirst({
            where: { id: notification.id },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedNotification.isRead).toBe(false);
        expect(updatedNotification.readAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to change read status of another member's notification",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const notification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Test notification",
            isRead: false,
            isArchived: false,
            data: {},
            notificationType: "test",
          },
        });

        const mutatorResult = yield* runMutator(notificationsClientMutators.changeReadStatus, {
          args: { id: notification.id, isRead: true },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] notifications.markReadByReadKey", () => {
  it.effect(
    "should mark only current member's unread, unarchived, unsnoozed notifications",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const readKey = NotificationKeys.post("post-id");

        const ownNotification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Own notification",
            isRead: false,
            isArchived: false,
            isSnoozed: false,
            readKeys: [readKey],
            data: {},
            notificationType: "test",
          },
        });
        const otherMemberNotification = yield* db.notification.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            body: "Other notification",
            isRead: false,
            isArchived: false,
            isSnoozed: false,
            readKeys: [readKey],
            data: {},
            notificationType: "test",
          },
        });
        const archivedNotification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Archived notification",
            isRead: false,
            isArchived: true,
            isSnoozed: false,
            readKeys: [readKey],
            data: {},
            notificationType: "test",
          },
        });
        const snoozedNotification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Snoozed notification",
            isRead: false,
            isArchived: false,
            isSnoozed: true,
            readKeys: [readKey],
            data: {},
            notificationType: "test",
          },
        });

        const mutatorResult = yield* runMutator(notificationsClientMutators.markReadByReadKey, {
          args: { readKey },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const notifications = yield* db.notification.findMany({
          where: {
            id: {
              in: [
                ownNotification.id,
                otherMemberNotification.id,
                archivedNotification.id,
                snoozedNotification.id,
              ],
            },
          },
          orderBy: { id: "asc" },
        });

        const byId = new Map(notifications.map((notification) => [notification.id, notification]));

        expect(byId.get(ownNotification.id)?.isRead).toBe(true);
        expect(byId.get(ownNotification.id)?.readAt).toBeInstanceOf(Date);
        expect(byId.get(otherMemberNotification.id)?.isRead).toBe(false);
        expect(byId.get(archivedNotification.id)?.isRead).toBe(false);
        expect(byId.get(snoozedNotification.id)?.isRead).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should succeed as a no-op when no notifications match",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(notificationsClientMutators.markReadByReadKey, {
          args: { readKey: NotificationKeys.post("post-id") },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] notifications.markReadByDeleteKey", () => {
  it.effect(
    "marks only current member notifications whose delete keys contain the requested key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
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

        const result = yield* runMutator(notificationsClientMutators.markReadByDeleteKey, {
          args: { deleteKey },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.notification.findMany({
            where: { id: { in: [matching.id, nonMatching.id] } },
            orderBy: { id: "asc" },
            select: { activeEpisodeGroupId: true, id: true, isRead: true, readAt: true },
          }),
        ).toEqual(
          [
            {
              activeEpisodeGroupId: null,
              id: matching.id,
              isRead: true,
              readAt: expect.any(Date),
            },
            { activeEpisodeGroupId: null, id: nonMatching.id, isRead: false, readAt: null },
          ].sort((left, right) => left.id.localeCompare(right.id)),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] notifications.changeArchivedStatus", () => {
  it.effect(
    "should change archived status of own notification",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const notification = yield* db.notification.create({
          data: {
            activeEpisodeGroupId: "post-1",
            memberId: BRUNO_MEMBER_ID,
            body: "Test notification",
            isRead: false,
            isArchived: false,
            data: {},
            notificationType: "test",
          },
        });

        const mutatorResult = yield* runMutator(notificationsClientMutators.changeArchivedStatus, {
          args: { id: notification.id, isArchived: true },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedNotification = yield* db.notification
          .findFirst({
            where: { id: notification.id },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedNotification.isArchived).toBe(true);
        expect(updatedNotification.activeEpisodeGroupId).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to change archived status of another member's notification",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const notification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Test notification",
            isRead: false,
            isArchived: false,
            data: {},
            notificationType: "test",
          },
        });

        const mutatorResult = yield* runMutator(notificationsClientMutators.changeArchivedStatus, {
          args: { id: notification.id, isArchived: true },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
