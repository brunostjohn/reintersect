import { Duration, Effect, Schedule } from "effect";

const EXTERNAL_SERVICE_RETRY_SCHEDULE = Schedule.exponential(1000);
const EXTERNAL_SERVICE_TIMEOUT = Duration.seconds(20);

/**
 * Shared resilience tail for external-service job effects: retry transient
 * failures, bound the total wait, and log the final cause before re-raising it
 * to the worker.
 */
export const withExternalServiceResilience =
  (label: string, context: Record<string, unknown>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.retry(EXTERNAL_SERVICE_RETRY_SCHEDULE),
      Effect.timeout(EXTERNAL_SERVICE_TIMEOUT),
      Effect.onError((cause) => Effect.logError(label, { cause, ...context })),
    );
