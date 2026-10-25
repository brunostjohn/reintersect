import { TransactionService } from "@reintersect/effect/clientServices";
import { decodeTextAnchor, TextAnchorSchema, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { logReactionRemovals } from "#mutations/circleChat/serverHooks";
import { joinCircle } from "#mutations/circleMembership";
import { assertCircleWritable, findLockedCircleMessage } from "#mutations/lockedEntities";
import { assertReactionRemovable } from "#mutations/reactionRemoval";
import { rejectStagedMessage } from "#mutations/stagedMessages";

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

interface RemovedReaction {
  readonly id: string;
  readonly commentId: string;
  readonly emoji: string;
  readonly anchor?: unknown;
  readonly actorId?: string | null;
  readonly createdAt: number;
  readonly createdByTeamMember?: { readonly memberId: string } | undefined;
}

interface ReactionRemovalsOptions {
  readonly teamId: string;
  readonly removedByMemberId: string;
  readonly reactions: ReadonlyArray<RemovedReaction>;
}

const logRemovedReactions = ({ teamId, removedByMemberId, reactions }: ReactionRemovalsOptions) =>
  logReactionRemovals(
    Array.map(reactions, (reaction) => ({
      teamId,
      commentId: reaction.commentId,
      reactionId: reaction.id,
      emoji: reaction.emoji,
      anchor: reaction.anchor ?? null,
      reactorMemberId: reaction.createdByTeamMember?.memberId ?? null,
      reactorActorId: reaction.actorId ?? null,
      removedByMemberId,
      reactedAt: reaction.createdAt,
    })),
  );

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

      const { comment, teamId } = yield* findLockedCircleMessage({ commentId, ctx });

      yield* rejectStagedMessage(comment);
      yield* assertCircleWritable(teamId);
      yield* joinCircle({ teamId, ctx, source: "reaction" });

      const teamMember = yield* sessionTeamMember({ teamId, ctx });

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
              onRight: (stored) => textAnchorKey(stored) === textAnchorKey(requested),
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

      const { teamId } = yield* findLockedCircleMessage({ commentId, ctx });

      yield* assertCircleWritable(teamId);

      const teamMember = yield* sessionTeamMember({ teamId, ctx });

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
      yield* logRemovedReactions({ teamId, removedByMemberId: ctx.memberId, reactions });
    }),
  ),
  deleteById: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      commentId: Schema.String,
    }),
    Effect.fn("commentReaction.deleteById.client")(function* ({ args: { id, commentId }, ctx }) {
      const tx = yield* TransactionService;

      const { teamId } = yield* findLockedCircleMessage({ commentId, ctx });

      yield* assertCircleWritable(teamId);

      const teamMember = yield* sessionTeamMember({ teamId, ctx });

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

      yield* assertReactionRemovable({ reaction, teamId, ctx });

      yield* tx.mutate.teamMessageBoardPostCommentReaction.delete({ id: reaction.id });
      yield* logRemovedReactions({
        teamId,
        removedByMemberId: ctx.memberId,
        reactions: [reaction],
      });
    }),
  ),
};
