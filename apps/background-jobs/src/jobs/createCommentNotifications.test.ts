import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Effect, Layer, Option } from "effect";
import { CreateCommentNotifications } from "#jobs/createCommentNotifications";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

interface CommentPostForTest {
  appStreamId: string | null;
  promotedAt: Date | null;
  repliedToMemberId?: string;
}

const CHAT_TEAM = {
  id: "team-1",
  orgId: "org-1",
  kind: "chat",
  slug: "circle",
  name: "Circle",
  emoji: "💬",
  connectPeer: null,
};

const layerFor = ({ appStreamId, promotedAt, repliedToMemberId }: CommentPostForTest) =>
  Layer.mergeAll(
    NotificationsTestLayer,
    PosthogTestLayer,
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      team: { findUnique: () => Effect.succeed(CHAT_TEAM) },
      teamMember: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostComment: {
        findFirst: () =>
          Effect.succeed(
            repliedToMemberId === undefined
              ? null
              : {
                  teamId: "team-1",
                  post: { teamId: "team-1" },
                  replyToMessage: { author: { memberId: repliedToMemberId } },
                },
          ),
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

  it.effect("tells the author of an inline reply's message and keeps them out of the burst", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* CreateCommentNotifications.run(
        { actorId: "actor-1", commentId: "comment-1", mentionedMemberIds: ["member-1"] },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toEqual([
        expect.objectContaining({ id: "person-mentioned-in-comment" }),
        {
          id: "chat-inline-reply",
          payload: { messageId: "comment-1", recipientMemberId: "member-2" },
          actorId: "actor-1",
          idempotencyKey: "comment-1-member-2",
          options: {},
        },
        expect.objectContaining({
          id: "new-post-activity",
          payload: expect.objectContaining({ excludedMemberIds: ["member-1", "member-2"] }),
        }),
      ]);
    }).pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
      Effect.provide(
        layerFor({ appStreamId: null, promotedAt: null, repliedToMemberId: "member-2" }),
      ),
    ),
  );

  it.effect("lets a mention win over an inline reply to the same person", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* CreateCommentNotifications.run(
        { actorId: "actor-1", commentId: "comment-1", mentionedMemberIds: ["member-2"] },
        Option.none(),
      );

      expect((yield* notifications.getScheduledNotifications).map(({ id }) => id)).toEqual([
        "person-mentioned-in-comment",
        "new-post-activity",
      ]);
    }).pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
      Effect.provide(
        layerFor({ appStreamId: null, promotedAt: null, repliedToMemberId: "member-2" }),
      ),
    ),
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
