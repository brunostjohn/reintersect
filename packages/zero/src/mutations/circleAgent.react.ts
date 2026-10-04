import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID, Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Match, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  assertCircleWritable,
  findLockedAccessiblePost,
  findLockedCommentPost,
} from "#mutations/lockedEntities";

interface AgentReactionOptions {
  readonly id: string;
  readonly targetId: string;
  readonly emoji: string;
  readonly createdAt: number;
  readonly ctx: SessionCtx;
}

const reactToPost = Effect.fn("circleAgent.react.post")(function* ({
  id,
  targetId,
  emoji,
  createdAt,
  ctx,
}: AgentReactionOptions) {
  const tx = yield* TransactionService;

  const replayed = yield* tx.run(builder.teamMessageBoardPostReaction.where("id", "=", id).one());

  if (replayed !== undefined) return false;

  const post = yield* findLockedAccessiblePost({ postId: targetId, ctx });

  yield* assertCircleWritable(post.teamId);

  const duplicate = yield* tx.run(
    builder.teamMessageBoardPostReaction
      .where("postId", "=", targetId)
      .where("actorId", "=", CIRCLE_AGENT_ACTOR_ID)
      .where("emoji", "=", emoji)
      .one(),
  );

  if (duplicate !== undefined) return false;

  yield* tx.mutate.teamMessageBoardPostReaction.insert({
    id,
    createdAt,
    updatedAt: createdAt,
    createdByTeamMemberId: null,
    actorId: CIRCLE_AGENT_ACTOR_ID,
    postId: targetId,
    emoji,
    anchor: null,
  });

  return true;
});

const reactToReply = Effect.fn("circleAgent.react.reply")(function* ({
  id,
  targetId,
  emoji,
  createdAt,
  ctx,
}: AgentReactionOptions) {
  const tx = yield* TransactionService;

  const replayed = yield* tx.run(
    builder.teamMessageBoardPostCommentReaction.where("id", "=", id).one(),
  );

  if (replayed !== undefined) return false;

  const { post } = yield* findLockedCommentPost({ commentId: targetId, ctx });

  yield* assertCircleWritable(post.teamId);

  const duplicate = yield* tx.run(
    builder.teamMessageBoardPostCommentReaction
      .where("commentId", "=", targetId)
      .where("actorId", "=", CIRCLE_AGENT_ACTOR_ID)
      .where("emoji", "=", emoji)
      .one(),
  );

  if (duplicate !== undefined) return false;

  yield* tx.mutate.teamMessageBoardPostCommentReaction.insert({
    id,
    createdAt,
    updatedAt: createdAt,
    createdByTeamMemberId: null,
    actorId: CIRCLE_AGENT_ACTOR_ID,
    commentId: targetId,
    emoji,
    anchor: null,
  });

  return true;
});

export const circleAgentReactMutators = {
  react: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      target: Schema.Literal("post", "reply"),
      targetId: Schema.String,
      emoji: Schema.String,
      createdAt: Schema.Int,
    }),
    Effect.fn("circleAgent.react.client")(function* ({
      args: { id, target, targetId, emoji, createdAt },
      ctx,
    }) {
      const reaction = { id, targetId, emoji, createdAt, ctx };

      const created = yield* Match.value(target).pipe(
        Match.when("post", () => reactToPost(reaction)),
        Match.when("reply", () => reactToReply(reaction)),
        Match.exhaustive,
      );

      yield* Effect.annotateCurrentSpan({ target, created });

      return { created };
    }),
  ),
};
