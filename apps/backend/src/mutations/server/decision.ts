import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import {
  DecideArgsSchema,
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
      args: { postId, decisionRunId, anchorReplyId },
      ctx,
    }) {
      const schedule = yield* BackgroundJobs;
      const db = yield* PrismaService;

      yield* decisionClientMutators.decide.effect({
        args: { postId, decisionRunId, anchorReplyId },
        ctx,
      });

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

      yield* defer(scheduleGathering);
    }),
  ),
  remove: defineServerEffectMutator(
    RemoveDecisionArgsSchema,
    Effect.fn("decision.remove.server")(function* ({
      args: { postId, expectedDecisionId, expectedDecisionRunId },
      ctx,
    }) {
      const schedule = yield* BackgroundJobs;

      const { didRemove, removedDecisionId } = yield* decisionClientMutators.remove.effect({
        args: { postId, expectedDecisionId, expectedDecisionRunId },
        ctx,
      });

      if (!didRemove) return;

      yield* Option.fromNullable(removedDecisionId).pipe(
        Option.match({
          onNone: () => Effect.void,
          onSome: (decisionId) =>
            schedule("remove-post-decision-notifications", {
              payload: { decisionId },
              idempotencyKey: `${decisionId}:remove-decision-notifications`,
              attempts: 3,
              backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            }).pipe(defer),
        }),
      );
      yield* defer(schedulePostSync(postId), schedulePostDecisionSync(postId));
    }),
  ),
};
