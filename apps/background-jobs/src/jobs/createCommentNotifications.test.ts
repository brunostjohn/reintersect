import { describe, expect, it } from "@effect/vitest";
import { NotificationsTest, NotificationsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { CreateCommentNotifications } from "#jobs/createCommentNotifications";

const PrismaTestLayer = Layer.succeed(PrismaService, {
  $transaction: (effect: Effect.Effect<unknown>) => effect,
  teamMember: { findMany: () => Effect.succeed([]) },
  teamMessageBoardPostComment: {
    findFirstOrThrow: () =>
      Effect.succeed({
        event: { id: "activity-1" },
        post: { authorId: "actor-1", id: "post-1", teamId: "team-1" },
      }),
  },
} as never);
const TestLayer = Layer.merge(NotificationsTestLayer, PrismaTestLayer);

describe("createCommentNotifications", () => {
  it.effect("schedules mentions before a generic reply with the same recipients excluded", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* CreateCommentNotifications.run(
        {
          actorId: "actor-1",
          commentId: "comment-1",
          mentionedMemberIds: ["member-1", "member-2"],
        },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toEqual([
        {
          id: "person-mentioned-in-comment",
          payload: { commentId: "comment-1", mentionedMemberId: "member-1" },
          actorId: "actor-1",
          idempotencyKey: "comment-comment-1-member-1",
          options: {},
        },
        {
          id: "person-mentioned-in-comment",
          payload: { commentId: "comment-1", mentionedMemberId: "member-2" },
          actorId: "actor-1",
          idempotencyKey: "comment-comment-1-member-2",
          options: {},
        },
        {
          id: "new-post-activity",
          payload: {
            eventId: "activity-1",
            excludedMemberIds: ["member-1", "member-2"],
            postId: "post-1",
            repliesToId: null,
            replyId: "comment-1",
            teamId: "team-1",
          },
          actorId: "actor-1",
          idempotencyKey: "comment-1",
          options: { delay: 10_000 },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("routes sub-replies through the post activity notification", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* CreateCommentNotifications.run(
        {
          actorId: "actor-1",
          commentId: "comment-1",
          mentionedMemberIds: [],
          repliesToId: "comment-parent",
        },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toEqual([
        {
          id: "new-post-activity",
          payload: {
            eventId: "activity-1",
            excludedMemberIds: [],
            postId: "post-1",
            repliesToId: "comment-parent",
            replyId: "comment-1",
            teamId: "team-1",
          },
          actorId: "actor-1",
          idempotencyKey: "comment-1",
          options: { delay: 10_000 },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
