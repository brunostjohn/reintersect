import { Duration, Effect, pipe, Ref, Schedule } from "effect";

interface EnqueueWithResilienceOptions<A, E, R> {
  effect: Effect.Effect<A, E, R>;
  jobId: string;
}

const ENQUEUE_RETRY_SCHEDULE = pipe(
  Schedule.exponential(Duration.millis(250)),
  Schedule.compose(Schedule.recurs(3)),
  Schedule.jittered,
);

export const enqueueWithResilience = Effect.fn("enqueueWithResilience")(function* <A, E, R>({
  effect,
  jobId,
}: EnqueueWithResilienceOptions<A, E, R>) {
  const retries = yield* Ref.make(0);
  const schedule = ENQUEUE_RETRY_SCHEDULE.pipe(
    Schedule.onDecision((_, decision) =>
      decision._tag === "Done"
        ? Effect.void
        : Ref.updateAndGet(retries, (count) => count + 1).pipe(
            Effect.flatMap((retryCount) =>
              Effect.logWarning("Retrying background job enqueue", {
                jobId,
                retryCount,
              }),
            ),
          ),
    ),
  );

  return yield* effect.pipe(
    Effect.retry(schedule),
    Effect.tapErrorCause((cause) =>
      Ref.get(retries).pipe(
        Effect.flatMap((retryCount) =>
          Effect.logError("Failed to enqueue background job", { cause, jobId, retryCount }),
        ),
      ),
    ),
    Effect.onExit(() =>
      Ref.get(retries).pipe(
        Effect.flatMap((retryCount) =>
          Effect.annotateCurrentSpan({ "bullmq.enqueue.retry_count": retryCount }),
        ),
      ),
    ),
    Effect.withSpan("bullmq.enqueue", {
      attributes: { "bullmq.job.name": jobId },
      kind: "producer",
    }),
  );
});
