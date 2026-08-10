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

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(subscriber?.commentId).toBe(comment.id);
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
