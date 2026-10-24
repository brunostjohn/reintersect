import type { ConversationStartedOptions } from "#circleChat/place/analytics";
import { describe, expect, it } from "@effect/vitest";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Option } from "effect";
import { captureConversationsStarted, conversationOpeners } from "#circleChat/place/analytics";
import { chatMessage, circleScope } from "#circleChat/testFixtures";

const maya = { memberId: "member-maya", userId: "user-maya" };

const options: ConversationStartedOptions = {
  circle: circleScope({ teamId: "team-1", organizationId: "org-1" }),
  pass: "place",
  pipeline: "frontier",
  createdPostIds: ["post-new", "post-bots"],
  applied: [
    {
      messageId: "m-1",
      fromPostId: null,
      toPostId: "post-new",
      outcome: "applied",
      filing: "machine",
    },
    {
      messageId: "m-2",
      fromPostId: null,
      toPostId: "post-new",
      outcome: "applied",
      filing: "machine",
    },
    {
      messageId: "m-3",
      fromPostId: null,
      toPostId: "post-bots",
      outcome: "applied",
      filing: "machine",
    },
  ],
  targets: [
    {
      message: chatMessage({ id: "m-1" }),
      filing: "pending",
      postId: null,
      authorName: "Maya",
      member: Option.some(maya),
    },
    {
      message: chatMessage({ id: "m-2", authorId: "kai" }),
      filing: "pending",
      postId: null,
      authorName: "Kai",
      member: Option.some({ memberId: "member-kai", userId: "user-kai" }),
    },
    {
      message: chatMessage({ id: "m-3", authorId: "bot", authorKind: "app" }),
      filing: "pending",
      postId: null,
      authorName: "Deploy bot",
      member: Option.none(),
    },
  ],
};

describe("conversationOpeners", () => {
  it("credits the first member who wrote in each new conversation", () => {
    expect(conversationOpeners(options)).toEqual([
      { postId: "post-new", member: maya, messageCount: 2 },
    ]);
  });
});

describe("captureConversationsStarted", () => {
  it.effect("captures one deduplicated event per conversation the machine started", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* captureConversationsStarted(options);

      const events = yield* posthog.getCapturedEvents;

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "circle_chat_conversation_started",
        distinctId: "user-maya",
        properties: expect.objectContaining({
          conversation_id: "post-new",
          message_count: 2,
          pass: "place",
          pipeline: "frontier",
          $insert_id: "circle_chat_conversation_started:post-new",
        }),
      });
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("never fails the placement when analytics fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;

      expect(yield* Effect.exit(captureConversationsStarted(options))).toMatchObject({
        _tag: "Success",
      });
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );
});
