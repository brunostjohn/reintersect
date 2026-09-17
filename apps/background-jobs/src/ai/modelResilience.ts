import { type Duration, Effect, Schedule } from "effect";
import { countGenerationAttempts } from "#ai/generationObservability";

const TRANSIENT_MODEL_FAILURE =
  /\b(429|500|502|503|504)\b|rate.?limit|too many requests|timeout|timed out|ECONNRESET|EPIPE|socket hang up|fetch failed/i;

export const isTransientModelFailure = (error: unknown) =>
  TRANSIENT_MODEL_FAILURE.test(String(error));

interface ModelRetryScheduleOptions {
  readonly base: Duration.DurationInput;
  readonly delayCap: Duration.DurationInput;
  readonly totalBudget: Duration.DurationInput;
}

export const makeModelRetrySchedule = ({
  base,
  delayCap,
  totalBudget,
}: ModelRetryScheduleOptions) =>
  Schedule.exponential(base).pipe(
    Schedule.union(Schedule.spaced(delayCap)),
    Schedule.jitteredWith({ min: 0.8, max: 1.2 }),
    Schedule.upTo(totalBudget),
    Schedule.whileInput(isTransientModelFailure),
  );

interface ModelRetryOptions<Out, R> {
  readonly timeout: Duration.DurationInput;
  readonly schedule: Schedule.Schedule<Out, unknown, R>;
}

export const withModelRetry =
  <Out, R2>({ timeout, schedule }: ModelRetryOptions<Out, R2>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(Effect.timeout(timeout), Effect.retry(schedule), countGenerationAttempts);
