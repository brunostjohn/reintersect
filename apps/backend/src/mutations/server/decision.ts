import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { DecideArgsSchema, decisionClientMutators } from "@reintersect/zero/mutations";
import { Clock, Effect } from "effect";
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
};
