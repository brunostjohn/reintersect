// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "@/__test__";
import { notificationsClientMutators } from "@/mutations/client/notifications";

describe("[zero.client] notifications.changeReadStatus", () => {
  it.effect(
    "should change read status of own notification",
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

describe("[zero.client] notifications.changeArchivedStatus", () => {
  it.effect(
    "should change archived status of own notification",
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
