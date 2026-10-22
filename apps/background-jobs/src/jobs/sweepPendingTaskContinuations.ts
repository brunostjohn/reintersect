import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect } from "effect";
import { SweepPendingTaskContinuationsDefinition } from "#jobDefinitions/sweepPendingTaskContinuations";
import { implementJob } from "#lib/jobs/index";
import { STALE_CONTINUATION_CLAIM_TIMEOUT } from "#services/codingRuntimeContinuations";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";

const SWEEP_BATCH_SIZE = 100;
const PENDING_CONTINUATION_GRACE = Duration.seconds(30);

export const SweepPendingTaskContinuations = implementJob(SweepPendingTaskContinuationsDefinition, {
  run: Effect.fn("jobs.sweepPendingTaskContinuations")(function* () {
    const db = yield* PrismaService;
    const scheduling = yield* CodingRuntimeScheduling;

    const now = yield* Clock.currentTimeMillis;
    const pendingCutoff = new Date(now - Duration.toMillis(PENDING_CONTINUATION_GRACE));
    const staleClaimCutoff = new Date(now - Duration.toMillis(STALE_CONTINUATION_CLAIM_TIMEOUT));
    const stale = yield* db.memberAgentConversationTask.findMany({
      where: {
        OR: [
          { continuationState: "Pending", finishedAt: { lt: pendingCutoff } },
          { continuationState: "Claimed", continuationClaimedAt: { lt: staleClaimCutoff } },
        ],
      },
      select: { conversationId: true },
      distinct: ["conversationId"],
      orderBy: { finishedAt: "asc" },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      stale,
      ({ conversationId }) =>
        scheduling.scheduleContinuations(conversationId).pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to re-drive a pending task continuation", cause).pipe(
              Effect.annotateLogs({ conversationId }),
            ),
          ),
          Effect.ignore,
        ),
      { concurrency: 2, discard: true },
    );
  }),
});
