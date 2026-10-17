import {
  DecisionResolutionNoteSchema,
  isActiveDecisionRunStatus,
} from "@reintersect/decisions/utils";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { postCounts } from "#helpers/index";
import { assertCircleWritable, findLockedAccessiblePost } from "#mutations/lockedEntities";

export const DecideArgsSchema = Schema.Struct({
  postId: Schema.String,
  decisionRunId: Schema.String,
  resultDecisionId: Schema.String,
  anchorReplyId: Schema.NullOr(Schema.String),
  resolutionNote: Schema.NullOr(DecisionResolutionNoteSchema),
}).pipe(
  Schema.filter(
    ({ anchorReplyId, resolutionNote }) =>
      anchorReplyId === null || resolutionNote === null || "reply resolution cannot include a note",
  ),
);

export const RemoveDecisionArgsSchema = Schema.Struct({
  postId: Schema.String,
  expectedDecisionId: Schema.NullOr(Schema.String),
  expectedDecisionRunId: Schema.NullOr(Schema.String),
});

export class DecisionPostNotFoundError extends Schema.TaggedError<DecisionPostNotFoundError>()(
  "DecisionPostNotFoundError",
  { postId: Schema.String },
) {}

export class DecisionAnchorReplyNotFoundError extends Schema.TaggedError<DecisionAnchorReplyNotFoundError>()(
  "DecisionAnchorReplyNotFoundError",
  { postId: Schema.String, anchorReplyId: Schema.String },
) {}

export class DecisionRemovalTargetChangedError extends Schema.TaggedError<DecisionRemovalTargetChangedError>()(
  "DecisionRemovalTargetChangedError",
  { postId: Schema.String },
) {}

export const decisionClientMutators = {
  decide: defineEffectMutator(
    DecideArgsSchema,
    Effect.fn("decision.decide.client")(function* ({
      args: { postId, decisionRunId, resultDecisionId, anchorReplyId, resolutionNote },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const post = yield* findLockedAccessiblePost({ postId, ctx }).pipe(
        Effect.catchTag("NoSuchElementException", () => new DecisionPostNotFoundError({ postId })),
      );

      yield* assertCircleWritable(post.teamId);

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

      const counts = yield* tx.run(
        builder.teamMessageBoardPostCounts.where("id", "=", postId).one(),
      );

      yield* tx.mutate.teamMessageBoardPostDecisionRun.insert({
        id: decisionRunId,
        postId,
        requestedByMemberId: ctx.memberId,
        commentCountAtResolve: postCounts({ ...post, counts }).commentCount,
        resultDecisionId,
        resolutionNote,
        status: "queued",
        createdAt: now,
        updatedAt: now,
      });
      yield* tx.mutate.teamMessageBoardPost.update({
        id: postId,
        latestDecisionRunId: decisionRunId,
      });

      return { teamId: post.teamId };
    }),
  ),
  remove: defineEffectMutator(
    RemoveDecisionArgsSchema,
    Effect.fn("decision.remove.client")(function* ({
      args: { postId, expectedDecisionId, expectedDecisionRunId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const post = yield* findLockedAccessiblePost({ postId, ctx }).pipe(
        Effect.catchTag("NoSuchElementException", () => new DecisionPostNotFoundError({ postId })),
      );

      yield* assertCircleWritable(post.teamId);

      if (post.currentDecisionId === null && post.latestDecisionRunId === null) {
        return {
          didRemove: false,
          removedDecisionId: null,
          cancelledRunId: null,
          teamId: post.teamId,
        };
      }

      const currentDecision = yield* Option.fromNullable(post.currentDecisionId).pipe(
        Option.map((decisionId) =>
          tx
            .run(builder.teamMessageBoardPostDecision.where("id", "=", decisionId).one())
            .pipe(Effect.map(Option.fromNullable)),
        ),
        Effect.transposeOption,
        Effect.map(Option.flatten),
      );
      const expectedDecisionMatches = Option.match(currentDecision, {
        onNone: () => expectedDecisionId === null,
        onSome: (decision) =>
          decision.id === expectedDecisionId ||
          (expectedDecisionId === null && decision.sourceRunId === expectedDecisionRunId),
      });
      const expectedRunMatches = post.latestDecisionRunId === expectedDecisionRunId;

      if (!(expectedDecisionMatches && expectedRunMatches)) {
        return {
          didRemove: false,
          removedDecisionId: null,
          cancelledRunId: null,
          teamId: post.teamId,
        };
      }

      const latestRun = yield* Option.fromNullable(post.latestDecisionRunId).pipe(
        Option.map((runId) =>
          tx
            .run(builder.teamMessageBoardPostDecisionRun.where("id", "=", runId).one())
            .pipe(Effect.map(Option.fromNullable)),
        ),
        Effect.transposeOption,
        Effect.map(Option.flatten),
      );
      const activeRun = Option.filter(latestRun, (run) => isActiveDecisionRunStatus(run.status));

      yield* Option.match(activeRun, {
        onNone: () => Effect.void,
        onSome: (run) =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;

            yield* tx.mutate.teamMessageBoardPostDecisionRun.update({
              id: run.id,
              status: "superseded",
              completedAt: now,
              updatedAt: now,
            });
          }),
      });
      yield* tx.mutate.teamMessageBoardPost.update({
        id: postId,
        currentDecisionId: null,
        latestDecisionRunId: null,
      });

      const decisionLink = yield* tx.run(
        builder.publicLink.where("postId", "=", postId).where("kind", "=", "decision").one(),
      );

      if (decisionLink !== undefined) yield* tx.mutate.publicLink.delete({ id: decisionLink.id });

      return {
        didRemove: true,
        cancelledRunId: Option.match(activeRun, { onNone: () => null, onSome: (run) => run.id }),
        removedDecisionId: Option.match(currentDecision, {
          onNone: () => null,
          onSome: ({ id }) => id,
        }),
        teamId: post.teamId,
      };
    }),
  ),
};
