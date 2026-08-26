import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { commentClientMutators } from "#mutations/index";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

describe("[zero.client] comment.subscribeThread", () => {
  it.effect(
    "should subscribe an active circle member to a live reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(7),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });
        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, team: { posts: { some: { id: comment.postId } } } },
        });
        yield* db.teamMessageBoardPostSubscriber.deleteMany({
          where: { postId: comment.postId, teamMemberId: teamMember.id },
        });
        const subscriberId = createId();

        const result = yield* runMutator(commentClientMutators.subscribeThread, {
          args: {
            commentId: comment.id,
            id: subscriberId,
            receiveNotifications: true,
          },
          ctx,
        }).pipe(Effect.exit);
        const subscriber = yield* db.teamMessageBoardPostCommentThreadSubscriber.findUnique({
          where: { id: subscriberId },
        });
        const postSubscriber = yield* db.teamMessageBoardPostSubscriber.findUnique({
          where: {
            postId_teamMemberId: { postId: comment.postId, teamMemberId: teamMember.id },
          },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(subscriber?.commentId).toBe(comment.id);
        expect(subscriber?.notificationsMuted).toBe(false);
        expect(subscriber?.receiveNotifications).toBe(true);
        expect(postSubscriber).toMatchObject({
          notificationPreference: "following",
          receiveNotifications: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should set and clear a thread notification mute",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(7),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });
        const subscriberId = createId();

        yield* runMutator(commentClientMutators.setNotificationMute, {
          args: {
            commentId: comment.id,
            id: subscriberId,
            notificationsMuted: true,
          },
          ctx,
        });
        const muted = yield* db.teamMessageBoardPostCommentThreadSubscriber.findUniqueOrThrow({
          where: { id: subscriberId },
        });

        expect(muted).toMatchObject({
          notificationsMuted: true,
          receiveNotifications: false,
        });

        yield* runMutator(commentClientMutators.setNotificationMute, {
          args: {
            commentId: comment.id,
            id: createId(),
            notificationsMuted: false,
          },
          ctx,
        });
        const unmuted = yield* db.teamMessageBoardPostCommentThreadSubscriber.findUniqueOrThrow({
          where: { id: subscriberId },
        });

        expect(unmuted).toMatchObject({
          notificationsMuted: false,
          receiveNotifications: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject subscribing to a deleted reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(8),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        yield* db.teamMessageBoardPostComment.delete({ where: { id: comment.id } });

        const result = yield* runMutator(commentClientMutators.subscribeThread, {
          args: {
            commentId: comment.id,
            id: createId(),
            receiveNotifications: true,
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
