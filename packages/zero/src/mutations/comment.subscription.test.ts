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

describe("[zero.client] comment.setNotificationMute", () => {
  it.effect(
    "sets and clears a thread notification mute",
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

        expect(muted.notificationsMuted).toBe(true);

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

        expect(unmuted.notificationsMuted).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a deleted reply",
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

        const result = yield* runMutator(commentClientMutators.setNotificationMute, {
          args: {
            commentId: comment.id,
            id: createId(),
            notificationsMuted: true,
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
