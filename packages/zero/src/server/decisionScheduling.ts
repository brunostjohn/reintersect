import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect } from "effect";

export const failUnscheduledDecisionRun = (decisionRunId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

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
  );
