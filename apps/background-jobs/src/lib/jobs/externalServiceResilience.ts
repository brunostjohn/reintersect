import { Cause, Duration, Effect, Option, Schedule, Schema } from "effect";

const RetryableExternalServiceErrorSchema = Schema.Struct({
  retryable: Schema.Literal(true),
});
const TaggedErrorSchema = Schema.Struct({ _tag: Schema.String });

const isTransientExternalServiceError = Schema.is(RetryableExternalServiceErrorSchema);

const failureTag = (cause: Cause.Cause<unknown>) =>
  Option.match(Cause.failureOption(cause), {
    onNone: () => "defect-or-interruption",
    onSome: (error) =>
      Option.match(Schema.decodeUnknownOption(TaggedErrorSchema)(error), {
        onNone: () => "unclassified-error",
        onSome: ({ _tag }) => _tag,
      }),
  });

const EXTERNAL_SERVICE_RETRY_SCHEDULE = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.intersect(Schedule.recurWhile(isTransientExternalServiceError)),
  Schedule.intersect(Schedule.recurs(2)),
  Schedule.jitteredWith({ min: 0.8, max: 1.2 }),
);
const EXTERNAL_SERVICE_TIMEOUT = Duration.seconds(20);

/**
 * Shared resilience tail for external-service job effects: retry transient
 * failures, bound the total wait, and log the final cause before re-raising it
 * to the worker.
 */
export const withExternalServiceResilience =
  (label: string, safeContext: Readonly<Record<string, boolean | number | string>>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.retry(EXTERNAL_SERVICE_RETRY_SCHEDULE),
      Effect.timeout(EXTERNAL_SERVICE_TIMEOUT),
      Effect.onError((cause) =>
        Effect.logError(label, { failureTag: failureTag(cause), ...safeContext }),
      ),
    );
