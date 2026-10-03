import { AiError } from "@effect/ai";
import { type Duration, Effect, Match, Schedule, Schema } from "effect";
import { countGenerationAttempts } from "#ai/generationObservability";

const TRANSIENT_MODEL_FAILURE =
  /\b(429|500|502|503|504|524|529)\b|rate.?limit|too many requests|overloaded|timeout|timed out|\b(Transport|Decode) error\b|ECONNRESET|EPIPE|socket hang up|fetch failed/i;

const REQUEST_TIMEOUT_STATUS = 408;

const TOO_MANY_REQUESTS_STATUS = 429;

const SERVER_ERROR_STATUS = 500;

export type ModelFailureKind = "transport" | "rejected" | "malformed";

const StreamObjectFailure = Schema.TaggedStruct("StreamObjectError", { reason: Schema.String });

export const isTransientStatus = (status: number) =>
  status === REQUEST_TIMEOUT_STATUS ||
  status === TOO_MANY_REQUESTS_STATUS ||
  status >= SERVER_ERROR_STATUS;

export const modelFailureKind = (error: AiError.AiError) =>
  Match.value(error).pipe(
    Match.withReturnType<ModelFailureKind>(),
    Match.tagsExhaustive({
      HttpRequestError: ({ reason }) => (reason === "Transport" ? "transport" : "rejected"),
      HttpResponseError: ({ reason, response }) =>
        reason !== "StatusCode" || isTransientStatus(response.status) ? "transport" : "rejected",
      MalformedOutput: () => "malformed",
      MalformedInput: () => "rejected",
      UnknownError: () => "rejected",
    }),
  );

export const isTransientModelFailure = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(AiError.isAiError, (failure) => modelFailureKind(failure) === "transport"),
    Match.when(Schema.is(StreamObjectFailure), ({ reason }) => reason === "transport"),
    Match.orElse((failure) => TRANSIENT_MODEL_FAILURE.test(String(failure))),
  );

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

export const withModelRetry =
  <Out, R2>(schedule: Schedule.Schedule<Out, unknown, R2>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(Effect.retry(schedule), countGenerationAttempts);
