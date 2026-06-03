import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { createServerTestLayer } from "@/__test__";
import { notificationsServerMutators } from "@/mutations/server/notifications";

describe("[zero.server] notifications.markReadByReadKey", () => {
  it.effect(
    "marks only current member notifications whose readKeys contain the requested key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const readKey = NotificationKeys.post("post-id");
        const otherReadKey = NotificationKeys.post("other-post-id");

        const matchingNotification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Matching notification",
            isRead: false,
            isArchived: false,
            isSnoozed: false,
            readKeys: [readKey],
            data: {},
            notificationType: "test",
          },
        });
        const nonMatchingNotification = yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            body: "Non-matching notification",
            isRead: false,
            isArchived: false,
            isSnoozed: false,
            readKeys: [otherReadKey],
            data: {},
            notificationType: "test",
          },
        });
        const otherMemberNotification = yield* db.notification.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            body: "Other member notification",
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
        const alreadyReadNotification = yield* db.notification.create({
          data: {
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
        });

        const result = yield* notificationsServerMutators.markReadByReadKey
          .effect({
            args: { readKey },
            ctx: {
              memberId: BRUNO_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: BRUNO_USER_ID,
            },
          })
          .pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const notifications = yield* db.notification.findMany({
          where: {
            id: {
              in: [
                matchingNotification.id,
                nonMatchingNotification.id,
                otherMemberNotification.id,
                archivedNotification.id,
                snoozedNotification.id,
                alreadyReadNotification.id,
              ],
            },
          },
        });
        const byId = new Map(notifications.map((notification) => [notification.id, notification]));

        expect(byId.get(matchingNotification.id)?.isRead).toBe(true);
        expect(byId.get(matchingNotification.id)?.readAt).toBeInstanceOf(Date);
        expect(byId.get(nonMatchingNotification.id)?.isRead).toBe(false);
        expect(byId.get(otherMemberNotification.id)?.isRead).toBe(false);
        expect(byId.get(archivedNotification.id)?.isRead).toBe(false);
        expect(byId.get(snoozedNotification.id)?.isRead).toBe(false);
        expect(byId.get(alreadyReadNotification.id)?.readAt?.toISOString()).toBe(
          "2026-06-02T19:34:11.924Z",
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
