import { TransactionService } from "@reintersect/effect/clientServices";
import {
  decodeTextAnchor,
  TextAnchorSchema,
  textAnchorEquivalence,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { assertCircleWritable, findLockedCommentPost } from "#mutations/lockedEntities";
import { assertReactionRemovable } from "#mutations/reactionRemoval";

interface SessionTeamMemberOptions {
  readonly teamId: string;
  readonly ctx: { readonly memberId: string; readonly userId: string; readonly orgId: string };
}

const sessionTeamMember = Effect.fn("reaction.sessionTeamMember.client")(function* ({
  teamId,
  ctx,
}: SessionTeamMemberOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", teamId).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

export const commentReactionClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
      anchor: Schema.optional(TextAnchorSchema),
    }),
    Effect.fn("commentReaction.create.client")(function* ({
      args: { emoji, commentId, id, createdAt, anchor },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const { post } = yield* findLockedCommentPost({ commentId, ctx });

      yield* assertCircleWritable(post.teamId);

      const teamMember = yield* sessionTeamMember({ teamId: post.teamId, ctx });

      const reactions = yield* tx.run(
        builder.teamMessageBoardPostCommentReaction
          .where("commentId", "=", commentId)
          .where("emoji", "=", emoji)
          .where("createdByTeamMemberId", "=", teamMember.id),
      );

      const hasEqualAnchor = Array.some(reactions, (reaction) =>
        Option.match(Option.fromNullable(anchor), {
          onNone: () => reaction.anchor == null,
          onSome: (requested) =>
            Either.match(decodeTextAnchor(reaction.anchor), {
              onLeft: () => false,
              onRight: (stored) => textAnchorEquivalence(stored, requested),
            }),
        }),
      );

      if (hasEqualAnchor)
        return yield* new AlreadyExistsException({
          message: "Reaction already exists",
          entityName: "commentReaction",
        });

      yield* tx.mutate.teamMessageBoardPostCommentReaction.insert({
        id,
        createdAt,
        updatedAt: createdAt,
        createdByTeamMemberId: teamMember.id,
        commentId,
        emoji,
        anchor: anchor ?? null,
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
    }),
    Effect.fn("commentReaction.delete.client")(function* ({ args: { emoji, commentId }, ctx }) {
      const tx = yield* TransactionService;

      const { post } = yield* findLockedCommentPost({ commentId, ctx });

      yield* assertCircleWritable(post.teamId);

      const teamMember = yield* sessionTeamMember({ teamId: post.teamId, ctx });

      const reactions = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("commentId", "=", commentId)
            .where("emoji", "=", emoji)
            .where("createdByTeamMemberId", "=", teamMember.id)
            .related("createdByTeamMember", (q) => q.related("member").one()),
        )
        .pipe(Effect.andThen(Option.liftPredicate(Array.isNonEmptyReadonlyArray)));

      yield* Effect.forEach(
        reactions,
        (reaction) =>
          Effect.if(reaction.createdByTeamMember?.memberId === ctx.memberId, {
            onTrue: () => tx.mutate.teamMessageBoardPostCommentReaction.delete({ id: reaction.id }),
            onFalse: () =>
              Effect.fail(
                new NotAllowedException({
                  message: "You are not allowed to delete this reaction",
                }),
              ),
          }),
        { discard: true },
      );
    }),
  ),
  deleteById: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      commentId: Schema.String,
    }),
    Effect.fn("commentReaction.deleteById.client")(function* ({ args: { id, commentId }, ctx }) {
      const tx = yield* TransactionService;

      const { post } = yield* findLockedCommentPost({ commentId, ctx });

      yield* assertCircleWritable(post.teamId);

      const teamMember = yield* sessionTeamMember({ teamId: post.teamId, ctx });

      const reaction = yield* tx
        .run(
          builder.teamMessageBoardPostCommentReaction
            .where("id", "=", id)
            .where("commentId", "=", commentId)
            .where(({ or, cmp }) =>
              or(cmp("createdByTeamMemberId", "=", teamMember.id), cmp("actorId", "IS NOT", null)),
            )
            .related("createdByTeamMember", (q) => q.related("member").one())
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* assertReactionRemovable({ reaction, teamId: post.teamId, ctx });

      yield* tx.mutate.teamMessageBoardPostCommentReaction.delete({ id: reaction.id });
    }),
  ),
};
