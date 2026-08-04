import { describe, expect, it } from "@effect/vitest";
import { AddNotificationError } from "@reintersect/background-jobs/errors";
import { NotificationsTest, NotificationsTestLayer } from "@reintersect/background-jobs/test";
import { Effect, Layer, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import { schedulePostMentionNotifications } from "#jobs/mentionNotificationScheduling";

const addNotificationFailure = new AddNotificationError({ originalError: Option.none() });

const FailingNotificationsLayer = Layer.succeed(
  Notifications,
  Effect.fn("notifications.add.failing")(() => Effect.fail(addNotificationFailure)) as never,
);

describe("post mention notification scheduling", () => {
  it.effect("schedules each recipient with a stable source key", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      expect(
        yield* schedulePostMentionNotifications({
          actorId: "actor-1",
          mentionedMemberIds: ["member-1", "member-2"],
          postId: "post-1",
        }),
      ).toEqual(["member-1", "member-2"]);

      expect(yield* notifications.getScheduledNotifications).toEqual([
        {
          id: "person-mentioned-in-post",
          payload: { mentionedMemberId: "member-1", postId: "post-1" },
          actorId: "actor-1",
          idempotencyKey: "post-post-1-member-1",
          options: {},
        },
        {
          id: "person-mentioned-in-post",
          payload: { mentionedMemberId: "member-2", postId: "post-1" },
          actorId: "actor-1",
          idempotencyKey: "post-post-1-member-2",
          options: {},
        },
      ]);
    }).pipe(Effect.provide(NotificationsTestLayer)),
  );

  it.effect("propagates notification enqueue failures for BullMQ to retry", () =>
    schedulePostMentionNotifications({
      actorId: "actor-1",
      mentionedMemberIds: ["member-1"],
      postId: "post-1",
    }).pipe(
      Effect.flip,
      Effect.andThen((error) => expect(error).toEqual(addNotificationFailure)),
      Effect.provide(FailingNotificationsLayer),
    ),
  );
});
