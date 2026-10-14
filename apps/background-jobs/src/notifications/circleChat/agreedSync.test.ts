import { describe, expect, it } from "@effect/vitest";
import { AGREEMENT_HOLD } from "@reintersect/chat-structuring/status";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Duration, Effect, TestClock } from "effect";
import { AGREED_NOTIFICATION } from "#notifications/circleChat/agreed";
import { syncAgreedNotifications } from "#notifications/circleChat/agreedSync";
import { CHAT_TEAM_ID, ChatNotificationsTestLayer } from "#notifications/circleChat/testFixtures";
import { NotificationsTest } from "#testFixtures/notifications";

const POST_ID = "agreed-post";

const AGREED_AT = new Date("2026-10-11T09:00:00.000Z");

const scheduledAgreed = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  const scheduled = yield* notifications.getScheduledNotifications;

  return scheduled.filter(({ id }) => id === AGREED_NOTIFICATION);
});

describe("syncAgreedNotifications", () => {
  it.effect(
    "schedules the participant notification for when the agreement has held",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(AGREED_AT.getTime() + 60_000);
        yield* syncAgreedNotifications({
          teamId: CHAT_TEAM_ID,
          change: {
            id: "change-1",
            postId: POST_ID,
            fromPhase: "discussing",
            toPhase: "agreed",
            card: { agreedAt: AGREED_AT },
          },
        });

        expect(yield* scheduledAgreed).toMatchObject([
          {
            payload: { teamId: CHAT_TEAM_ID, postId: POST_ID, changeId: "change-1" },
            idempotencyKey: `${POST_ID}-change-1`,
            options: { delay: Duration.toMillis(AGREEMENT_HOLD) - 60_000 },
          },
        ]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "removes the Agreed rows when the conversation moves on",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.notification.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            subject: "Agreed",
            body: "Agreed",
            tags: [],
            deleteKeys: [NotificationKeys.post(POST_ID)],
            readKeys: [NotificationKeys.post(POST_ID)],
            data: {},
            notificationType: AGREED_NOTIFICATION,
          },
        });
        yield* syncAgreedNotifications({
          teamId: CHAT_TEAM_ID,
          change: {
            id: "change-2",
            postId: POST_ID,
            fromPhase: "agreed",
            toPhase: "decided",
            card: { agreedAt: AGREED_AT },
          },
        });

        expect(
          yield* db.notification.count({ where: { notificationType: AGREED_NOTIFICATION } }),
        ).toBe(0);
        expect(yield* scheduledAgreed).toStrictEqual([]);
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
    { timeout: 60_000 },
  );
});
