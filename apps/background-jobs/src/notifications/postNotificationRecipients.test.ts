import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import {
  resolveNewPostRecipients,
  resolvePostReplyRecipients,
  resolvePostSubReplyRecipients,
} from "#notifications/postNotificationRecipients";

const ACTOR_ID = "actor";
const MENTIONED_MEMBER_ID = "mentioned";
const OTHER_MEMBER_ID = "other";

const findMany = vi.fn(() =>
  Effect.succeed([
    { memberId: ACTOR_ID },
    { memberId: MENTIONED_MEMBER_ID },
    { memberId: OTHER_MEMBER_ID },
  ]),
);

const PrismaLayer = Layer.succeed(PrismaService, {
  teamMember: {
    findMany,
  },
} as never);

describe("generic post notification recipients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.effect("lets a mention supersede each generic notification path", () =>
    Effect.gen(function* () {
      const options = {
        actorId: ACTOR_ID,
        excludedMemberIds: [MENTIONED_MEMBER_ID],
        replyId: "reply-1",
      };

      expect(
        yield* resolveNewPostRecipients({
          actorId: ACTOR_ID,
          excludedMemberIds: [MENTIONED_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([OTHER_MEMBER_ID]);
      expect(yield* resolvePostReplyRecipients(options)).toEqual([OTHER_MEMBER_ID]);
      expect(
        yield* resolvePostSubReplyRecipients({ ...options, repliesToId: "parent-reply-1" }),
      ).toEqual([OTHER_MEMBER_ID]);
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("uses positive legacy follows without treating thread watermarks as mutes", () =>
    Effect.gen(function* () {
      yield* resolveNewPostRecipients({
        actorId: ACTOR_ID,
        excludedMemberIds: [],
        postId: "post-1",
      });
      yield* resolvePostReplyRecipients({
        actorId: ACTOR_ID,
        excludedMemberIds: [],
        replyId: "reply-1",
      });
      yield* resolvePostSubReplyRecipients({
        actorId: ACTOR_ID,
        excludedMemberIds: [],
        repliesToId: "parent-reply-1",
      });

      expect(findMany).toHaveBeenNthCalledWith(1, {
        where: {
          notificationMode: "all",
          disabled: false,
          member: {
            deactivated: false,
            user: {
              firstName: { not: null },
              lastName: { not: null },
            },
          },
          team: { posts: { some: { id: "post-1" } } },
        },
        select: { memberId: true },
      });
      expect(findMany).toHaveBeenNthCalledWith(2, {
        where: {
          disabled: false,
          member: {
            deactivated: false,
            user: {
              firstName: { not: null },
              lastName: { not: null },
            },
          },
          team: { posts: { some: { comments: { some: { id: "reply-1" } } } } },
          OR: [
            { notificationMode: "all" },
            {
              postSubscriptions: {
                some: {
                  receiveNotifications: true,
                  post: { comments: { some: { id: "reply-1" } } },
                },
              },
            },
          ],
        },
        select: { memberId: true },
      });
      expect(findMany).toHaveBeenNthCalledWith(3, {
        where: {
          disabled: false,
          member: {
            deactivated: false,
            user: {
              firstName: { not: null },
              lastName: { not: null },
            },
          },
          team: { posts: { some: { comments: { some: { id: "parent-reply-1" } } } } },
          OR: [
            { notificationMode: "all" },
            {
              postSubscriptions: {
                some: {
                  receiveNotifications: true,
                  post: { comments: { some: { id: "parent-reply-1" } } },
                },
              },
            },
            {
              teamMessageBoardPostCommentThreadSubscribers: {
                some: { commentId: "parent-reply-1", receiveNotifications: true },
              },
            },
          ],
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("uses the immutable creation-time mention set", () =>
    Effect.gen(function* () {
      expect(
        yield* resolveNewPostRecipients({
          actorId: ACTOR_ID,
          excludedMemberIds: [],
          postId: "post-1",
        }),
      ).toEqual([MENTIONED_MEMBER_ID, OTHER_MEMBER_ID]);
    }).pipe(Effect.provide(PrismaLayer)),
  );
});
