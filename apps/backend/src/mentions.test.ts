import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { MAX_MENTION_RECIPIENTS } from "@reintersect/background-jobs";
import { NotificationsTest } from "@reintersect/background-jobs/test";
import { Effect } from "effect";
import { createServerTestLayer } from "@/__test__";
import { notifyPeopleMentionedInMessage, notifyPeopleMentionedInPost } from "@/mentions";

const contentWithMentions = (...memberIds: string[]): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: memberIds.map((id) => ({
        type: "mention",
        attrs: { id, itemType: "person", text: id },
      })),
    },
  ],
});

describe("mention notifications", () => {
  it.effect(
    "schedules one creation-only notification with deduplicated people",
    Effect.fn(
      function* () {
        const notifications = yield* NotificationsTest;

        yield* notifyPeopleMentionedInPost(
          "post-1",
          "actor-1",
          contentWithMentions("member-1"),
          contentWithMentions("member-1", "member-2"),
        );

        expect(yield* notifications.getScheduledNotifications).toEqual([
          {
            id: "person-mentioned-in-post",
            payload: {
              postId: "post-1",
              mentionedMemberId: "member-1",
            },
            actorId: "actor-1",
            idempotencyKey: "post-post-1-member-1",
            options: {},
          },
          {
            id: "person-mentioned-in-post",
            payload: {
              postId: "post-1",
              mentionedMemberId: "member-2",
            },
            actorId: "actor-1",
            idempotencyKey: "post-post-1-member-2",
            options: {},
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
  );

  it.effect(
    "caps notification fan-out",
    Effect.fn(
      function* () {
        const notifications = yield* NotificationsTest;
        const memberIds = Array.from(
          { length: MAX_MENTION_RECIPIENTS + 5 },
          (_, index) => `member-${index}`,
        );

        yield* notifyPeopleMentionedInPost("post-1", "actor-1", contentWithMentions(...memberIds));

        expect(yield* notifications.getScheduledNotifications).toHaveLength(MAX_MENTION_RECIPIENTS);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
  );

  it.effect(
    "does not schedule work when content has no person mentions",
    Effect.fn(
      function* () {
        const notifications = yield* NotificationsTest;
        yield* notifyPeopleMentionedInMessage("message-1", "actor-1", {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
        });

        expect(yield* notifications.getScheduledNotifications).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
  );
});
