import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { Notifications } from "#exports/services/notifications";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { CreateCommentNotifications } from "./createCommentNotifications";

vi.mock("#jobsList", () => {
  throw new Error("Comment notification scheduling must not load the job registry");
});

vi.mock("#notifications/circleChat/inlineReply", () => {
  throw new Error("Comment notification scheduling must not load the inline-reply renderer");
});

describe("comment notification import boundary", () => {
  it.effect("records queued notifications without importing unrelated handlers", () =>
    Effect.gen(function* () {
      const notify = yield* Notifications;
      const fixture = yield* NotificationsTest;

      expect(CreateCommentNotifications.id).toBe("create-comment-notifications");

      yield* notify("chat-inline-reply", {
        payload: { messageId: "message-1", recipientMemberId: "member-2" },
        actorId: "member-1",
        idempotencyKey: "message-1-member-2",
      });

      expect(yield* fixture.getScheduledNotifications).toEqual([
        {
          id: "chat-inline-reply",
          payload: { messageId: "message-1", recipientMemberId: "member-2" },
          actorId: "member-1",
          idempotencyKey: "message-1-member-2",
          options: {},
        },
      ]);
    }).pipe(Effect.provide(NotificationsTestLayer)),
  );
});
