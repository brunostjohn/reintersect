import { describe, expect, it } from "@effect/vitest";
import { NotificationsTest, NotificationsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { CreateCommentNotifications } from "#jobs/createCommentNotifications";

interface CommentPostForTest {
  appStreamId: string | null;
  promotedAt: Date | null;
}

const layerFor = ({ appStreamId, promotedAt }: CommentPostForTest) =>
  Layer.merge(
    NotificationsTestLayer,
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      teamMember: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostComment: {
        findFirstOrThrow: () =>
          Effect.succeed({
            event: appStreamId !== null && promotedAt === null ? null : { id: "activity-1" },
            post: { appStreamId, id: "post-1", promotedAt, teamId: "team-1" },
          }),
      },
    } as never),
  );
const TestLayer = layerFor({ appStreamId: null, promotedAt: null });

const appReplyActivity = {
  id: "new-post-activity",
  payload: {
    eventId: "activity-1",
    excludedMemberIds: [],
    postId: "post-1",
    repliesToId: null,
    replyId: "comment-1",
    teamId: "team-1",
  },
  actorId: "app-actor-1",
  idempotencyKey: "comment-1",
  options: { delay: 10_000 },
};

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

  it.effect("skips reply activity on an unpromoted app conversation", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* CreateCommentNotifications.run(
        { actorId: "app-actor-1", commentId: "comment-1", mentionedMemberIds: [] },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toEqual([]);
    }).pipe(Effect.provide(layerFor({ appStreamId: "stream-1", promotedAt: null }))),
  );

  it.effect("notifies reply activity once an app conversation is promoted", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* CreateCommentNotifications.run(
        { actorId: "app-actor-1", commentId: "comment-1", mentionedMemberIds: [] },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toEqual([appReplyActivity]);
    }).pipe(Effect.provide(layerFor({ appStreamId: "stream-1", promotedAt: new Date(0) }))),
  );
});
