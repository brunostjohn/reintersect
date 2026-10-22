import type { HostedRepositoryRecord } from "@reintersect/effect/services";
import { HOSTED_REPOSITORY_MOVE_STALL, HostedRepositories } from "@reintersect/effect/services";
import { Clock, Duration, Effect } from "effect";
import { SweepHostedRepositoriesDefinition } from "#jobDefinitions/sweepHostedRepositories";
import { implementJob } from "#lib/jobs/index";

const SWEEP_CONCURRENCY = 2;

const restoreStaleMove = Effect.fn("jobs.sweepHostedRepositories.restoreStaleMove")(function* (
  source: HostedRepositoryRecord,
) {
  const repositories = yield* HostedRepositories;

  yield* repositories.failMove(source);
  yield* Effect.logWarning("Restored a hosted repository whose move stalled", {
    repositoryId: source.id,
  });
});

export const SweepHostedRepositories = implementJob(SweepHostedRepositoriesDefinition, {
  run: Effect.fn("jobs.sweepHostedRepositories")(function* () {
    const repositories = yield* HostedRepositories;

    const now = yield* Clock.currentTimeMillis;
    const stalled = yield* repositories.staleMoves(
      new Date(now - Duration.toMillis(HOSTED_REPOSITORY_MOVE_STALL)),
    );

    yield* Effect.forEach(
      stalled,
      (source) =>
        restoreStaleMove(source).pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to restore a stalled hosted repository move", cause).pipe(
              Effect.annotateLogs({ repositoryId: source.id }),
            ),
          ),
          Effect.ignore,
        ),
      { concurrency: SWEEP_CONCURRENCY, discard: true },
    );

    const due = yield* repositories.dueForRetirement;

    yield* Effect.forEach(
      due,
      (repository) =>
        repositories.retire(repository).pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to retire a hosted repository", cause).pipe(
              Effect.annotateLogs({ repositoryId: repository.id }),
            ),
          ),
          Effect.ignore,
        ),
      { concurrency: SWEEP_CONCURRENCY, discard: true },
    );
  }),
});
