import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import {
  DecideArgsSchema,
  DecisionRemovalTargetChangedError,
  decisionClientMutators,
  RemoveDecisionArgsSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { schedulePostDecisionSync, schedulePostSync } from "#meilisearchSync";
import { defineServerEffectMutator } from "#zero/effect/server";

export const decisionServerMutators = {
  decide: defineServerEffectMutator(
    DecideArgsSchema,
    Effect.fn("decision.decide.server")(function* ({
      args: { postId, decisionRunId, resultDecisionId, anchorReplyId, resolutionNote },
      ctx,
    }) {
      const schedule = yield* BackgroundJobs;
      const db = yield* PrismaService;
      const analytics = yield* AnalyticsService;

      const validatedResolutionNote = yield* Option.fromNullable(resolutionNote).pipe(
        Option.map((document) => validateTiptapDocument({ type: "resolutionNote", document })),
        Effect.transposeOption,
        Effect.map(Option.getOrNull),
      );

      const { teamId } = yield* decisionClientMutators.decide.effect({
        args: {
          postId,
          decisionRunId,
          resultDecisionId,
          anchorReplyId,
          resolutionNote: validatedResolutionNote,
        },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      const scheduleGathering = schedule("gather-post-decision", {
        payload: { decisionRunId, anchorReplyId },
        idempotencyKey: `${decisionRunId}-gather`,
        attempts: 3,
        backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
      }).pipe(
        Effect.tapError(() =>
          Effect.gen(function* () {
            const failedAt = yield* Clock.currentTimeMillis;
            const failed = yield* db.teamMessageBoardPostDecisionRun.updateMany({
              where: {
                id: decisionRunId,
                status: "queued",
                post: { latestDecisionRunId: decisionRunId },
              },
              data: {
                status: "failed",
                failureReason: "We couldn't start this decision. Try again in a moment.",
                completedAt: new Date(failedAt),
              },
            });

            if (failed.count > 0) {
              return;
            }

            yield* db.teamMessageBoardPostDecisionRun.updateMany({
              where: { id: decisionRunId, status: "queued" },
              data: { status: "superseded", completedAt: new Date(failedAt) },
            });
          }).pipe(
            logAndIgnoreFailure({
              label: "decision.decide.scheduleCleanup",
              context: { decisionRunId },
            }),
          ),
        ),
      );

      yield* defer(
        session.capture("decision_requested", {
          post_id: postId,
          decision_run_id: decisionRunId,
          $insert_id: `decision-requested-${decisionRunId}`,
        }),
        scheduleGathering.pipe(
          Effect.andThen(() =>
            session.capture("decision_created", {
              post_id: postId,
              decision_run_id: decisionRunId,
              has_resolution_note: validatedResolutionNote !== null,
              has_anchor_reply: anchorReplyId !== null,
            }),
          ),
        ),
      );
    }),
  ),
  remove: defineServerEffectMutator(
    RemoveDecisionArgsSchema,
    Effect.fn("decision.remove.server")(function* ({
      args: { postId, expectedDecisionId, expectedDecisionRunId },
      ctx,
    }) {
      const schedule = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      const { didRemove, removedDecisionId, cancelledRunId, teamId } =
        yield* decisionClientMutators.remove.effect({
          args: { postId, expectedDecisionId, expectedDecisionRunId },
          ctx,
        });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* Effect.fail(new DecisionRemovalTargetChangedError({ postId })).pipe(
        Effect.when(() => !didRemove),
      );

      yield* Option.fromNullable(removedDecisionId).pipe(
        Option.map((decisionId) =>
          schedule("remove-post-decision-notifications", {
            payload: { decisionId },
            idempotencyKey: `${decisionId}:remove-decision-notifications`,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          }).pipe(defer),
        ),
        Effect.transposeOption,
        Effect.asVoid,
      );
      yield* defer(
        schedulePostSync(postId),
        schedulePostDecisionSync(postId),
        Option.match(Option.fromNullable(cancelledRunId), {
          onSome: (decisionRunId) =>
            session.capture("decision_run_cancelled", {
              post_id: postId,
              decision_run_id: decisionRunId,
              $insert_id: `decision-cancelled-${decisionRunId}`,
            }),
          onNone: () => Effect.void,
        }),
        session
          .capture("decision_removed", { post_id: postId })
          .pipe(Effect.when(() => removedDecisionId !== null)),
      );
    }),
  ),
};
