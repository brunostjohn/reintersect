import { isActiveDecisionRunStatus } from "@reintersect/decisions/runStatus";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { findLockedAccessiblePost } from "#mutations/lockedEntities";

export const DecideArgsSchema = Schema.Struct({
  postId: Schema.String,
  decisionRunId: Schema.String,
  anchorReplyId: Schema.NullOr(Schema.String),
});

export class DecisionPostNotFoundError extends Schema.TaggedError<DecisionPostNotFoundError>()(
  "DecisionPostNotFoundError",
  { postId: Schema.String },
) {}

export class DecisionAnchorReplyNotFoundError extends Schema.TaggedError<DecisionAnchorReplyNotFoundError>()(
  "DecisionAnchorReplyNotFoundError",
  { postId: Schema.String, anchorReplyId: Schema.String },
) {}

export const decisionClientMutators = {
  decide: defineEffectMutator(
    DecideArgsSchema,
    Effect.fn("decision.decide.client")(function* ({
      args: { postId, decisionRunId, anchorReplyId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const post = yield* findLockedAccessiblePost({ postId, ctx }).pipe(
        Effect.catchTag("NoSuchElementException", () => new DecisionPostNotFoundError({ postId })),
      );
      const activeRun = yield* Option.fromNullable(post.latestDecisionRunId).pipe(
        Option.map((latestRunId) =>
          tx
            .run(builder.teamMessageBoardPostDecisionRun.where("id", "=", latestRunId).one())
            .pipe(
              Effect.map((run) =>
                Option.fromNullable(run).pipe(
                  Option.filter((row) => isActiveDecisionRunStatus(row.status)),
                ),
              ),
            ),
        ),
        Effect.transposeOption,
        Effect.map(Option.flatten),
      );
      yield* Option.match(activeRun, {
        onNone: () => Effect.void,
        onSome: (run) =>
          tx.mutate.teamMessageBoardPostDecisionRun.update({
            id: run.id,
            status: "superseded",
            completedAt: now,
            updatedAt: now,
          }),
      });

      yield* Option.fromNullable(anchorReplyId).pipe(
        Option.match({
          onNone: () => Effect.void,
          onSome: (anchorId) =>
            tx
              .run(
                builder.teamMessageBoardPostComment
                  .where("id", "=", anchorId)
                  .where("postId", "=", postId)
                  .one(),
              )
              .pipe(
                Effect.andThen(Option.fromNullable),
                Effect.catchTag(
                  "NoSuchElementException",
                  () => new DecisionAnchorReplyNotFoundError({ postId, anchorReplyId: anchorId }),
                ),
                Effect.asVoid,
              ),
        }),
      );

      yield* tx.mutate.teamMessageBoardPostDecisionRun.insert({
        id: decisionRunId,
        postId,
        requestedByMemberId: ctx.memberId,
        status: "queued",
        createdAt: now,
        updatedAt: now,
      });
      yield* tx.mutate.teamMessageBoardPost.update({
        id: postId,
        latestDecisionRunId: decisionRunId,
      });
    }),
  ),
};
