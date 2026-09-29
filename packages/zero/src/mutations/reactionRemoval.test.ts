import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { commentReactionClientMutators, postReactionClientMutators } from "#mutations/index";

const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};
const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const NOT_ALLOWED = new NotAllowedException({
  message: "You are not allowed to delete this reaction",
});

const seedAgentReactions = Effect.fn("test.seedAgentReactions")(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  const postReaction = yield* db.teamMessageBoardPostReaction.create({
    data: { postId: ALL_HANDS_DISCUSSION_POST_ID, emoji: "🎉", actorId: CIRCLE_AGENT_ACTOR_ID },
  });
  const replyReaction = yield* db.teamMessageBoardPostCommentReaction.create({
    data: { commentId: reply.id, emoji: "🙏", actorId: CIRCLE_AGENT_ACTOR_ID },
  });

  return { replyId: reply.id, postReactionId: postReaction.id, replyReactionId: replyReaction.id };
});

describe("[zero.client] agent reaction removal", () => {
  it.effect(
    "lets a circle admin or owner remove the agent's reactions",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { replyId, postReactionId, replyReactionId } = yield* seedAgentReactions();

        const removedFromPost = yield* runMutator(postReactionClientMutators.deleteById, {
          args: { id: postReactionId, postId: ALL_HANDS_DISCUSSION_POST_ID },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        const removedFromReply = yield* runMutator(commentReactionClientMutators.deleteById, {
          args: { id: replyReactionId, commentId: replyId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(removedFromPost).toStrictEqual(Exit.succeed(undefined));
        expect(removedFromReply).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostReaction.count({ where: { id: postReactionId } }),
        ).toBe(0);
        expect(
          yield* db.teamMessageBoardPostCommentReaction.count({ where: { id: replyReactionId } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the agent's reactions when a circle member tries to remove them",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { replyId, postReactionId, replyReactionId } = yield* seedAgentReactions();

        const removedFromPost = yield* runMutator(postReactionClientMutators.deleteById, {
          args: { id: postReactionId, postId: ALL_HANDS_DISCUSSION_POST_ID },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const removedFromReply = yield* runMutator(commentReactionClientMutators.deleteById, {
          args: { id: replyReactionId, commentId: replyId },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(removedFromPost).toStrictEqual(Exit.fail(NOT_ALLOWED));
        expect(removedFromReply).toStrictEqual(Exit.fail(NOT_ALLOWED));
        expect(
          yield* db.teamMessageBoardPostReaction.count({ where: { id: postReactionId } }),
        ).toBe(1);
        expect(
          yield* db.teamMessageBoardPostCommentReaction.count({ where: { id: replyReactionId } }),
        ).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
