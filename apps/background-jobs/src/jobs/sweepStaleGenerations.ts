import { PrismaService } from "@reintersect/database";
import { liveGenerationStateWhere } from "@reintersect/database/turnState";
import { Clock, Duration, Effect } from "effect";
import { SweepStaleGenerationsDefinition } from "#jobDefinitions/sweepStaleGenerations";
import { implementJob } from "#lib/jobs/index";
import { reapDeadRun } from "#services/queuedRunReaping";

const SWEEP_BATCH_SIZE = 100;
const STALE_GENERATION_TIMEOUT = Duration.minutes(10);

export const SweepStaleGenerations = implementJob(SweepStaleGenerationsDefinition, {
  run: Effect.fn("jobs.sweepStaleGenerations")(function* () {
    const db = yield* PrismaService;

    const staleGenerationCutoff = new Date(
      (yield* Clock.currentTimeMillis) - Duration.toMillis(STALE_GENERATION_TIMEOUT),
    );
    const stale = yield* db.memberAgentConversationState.findMany({
      where: { ...liveGenerationStateWhere, updatedAt: { lt: staleGenerationCutoff } },
      select: { id: true },
      orderBy: { updatedAt: "asc" },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      stale,
      ({ id }) =>
        reapDeadRun(id).pipe(
          Effect.tap((cleared) =>
            Effect.logInfo("Cleared a dead generation").pipe(
              Effect.annotateLogs({ conversationId: id }),
              Effect.when(() => cleared),
            ),
          ),
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to reap a stale generation", cause).pipe(
              Effect.annotateLogs({ conversationId: id }),
            ),
          ),
          Effect.ignore,
        ),
      { concurrency: 2, discard: true },
    );
  }),
});
