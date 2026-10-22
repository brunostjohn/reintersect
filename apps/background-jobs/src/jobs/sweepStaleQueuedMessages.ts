import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect } from "effect";
import { SweepStaleQueuedMessagesDefinition } from "#jobDefinitions/sweepStaleQueuedMessages";
import { implementJob } from "#lib/jobs/index";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";

const SWEEP_BATCH_SIZE = 100;
const STALE_QUEUED_CLAIM_TIMEOUT = Duration.minutes(10);

export const SweepStaleQueuedMessages = implementJob(SweepStaleQueuedMessagesDefinition, {
  run: Effect.fn("jobs.sweepStaleQueuedMessages")(function* () {
    const db = yield* PrismaService;
    const scheduling = yield* QueuedMessageScheduling;

    const staleClaimCutoff = new Date(
      (yield* Clock.currentTimeMillis) - Duration.toMillis(STALE_QUEUED_CLAIM_TIMEOUT),
    );
    const stale = yield* db.memberAgentConversationQueuedMessage.findMany({
      where: { status: "Claimed", claimedAt: { lt: staleClaimCutoff } },
      select: { conversationId: true },
      distinct: ["conversationId"],
      orderBy: { claimedAt: "asc" },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      stale,
      ({ conversationId }) =>
        scheduling.scheduleQueueDrain(conversationId).pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to re-drive a stale queued message claim", cause).pipe(
              Effect.annotateLogs({ conversationId }),
            ),
          ),
          Effect.ignore,
        ),
      { concurrency: 2, discard: true },
    );
  }),
});
