import type { AiGenerationError } from "@reintersect/effect/errors";
import { readProviderFailure } from "@reintersect/effect/ai";
import { Array, Duration, Match, Option } from "effect";
import {
  isTransientModelFailure,
  isTransientStatus,
  makeModelRetrySchedule,
  withModelRetry,
} from "#ai/modelResilience";
import { StoryModelCallError } from "#stories/task/errors";

const MODEL_NOT_FOUND_STATUS = 404;

const ACCOUNT_STATUSES: ReadonlyArray<number> = [401, 402];

const isAccountStatus = (status: number) => Array.contains(ACCOUNT_STATUSES, status);

export const isAccountFailure = ({ status }: Pick<StoryModelCallError, "status">) =>
  status !== null && isAccountStatus(status);

export const withWriterRetry = withModelRetry(
  makeModelRetrySchedule({
    base: Duration.seconds(1),
    delayCap: Duration.seconds(8),
    totalBudget: Duration.seconds(45),
  }),
);

interface WriterCallFailure {
  readonly failure: StoryModelCallError["failure"];
  readonly status: number | null;
}

const statusFailure = (status: number) =>
  Match.value(status).pipe(
    Match.when(isTransientStatus, () => "transport" as const),
    Match.when(MODEL_NOT_FOUND_STATUS, () => "unavailable" as const),
    Match.when(isAccountStatus, () => "unavailable" as const),
    Match.orElse(() => "rejected" as const),
  );

const failureMessage = ({ failure, status }: WriterCallFailure) =>
  Match.value(failure).pipe(
    Match.when("transport", () => `Transport error (${status ?? "no response"})`),
    Match.when("unavailable", () => `Model unavailable (${status})`),
    Match.when("rejected", () => `Request rejected (${status ?? "no response"})`),
    Match.exhaustive,
  );

const callFailure = (error: AiGenerationError): WriterCallFailure => {
  const original = "originalError" in error.cause ? error.cause.originalError : Option.none();

  return Option.match(Option.flatMap(original, readProviderFailure), {
    onNone: () => ({
      failure: isTransientModelFailure(Option.getOrElse(original, () => error))
        ? "transport"
        : "rejected",
      status: null,
    }),
    onSome: ({ status, error: providerError }) =>
      Option.match(status, {
        onNone: () => ({
          failure: providerError.isRetryable ? "transport" : "rejected",
          status: null,
        }),
        onSome: (code) => ({ failure: statusFailure(code), status: code }),
      }),
  });
};

export const writerCallError = (model: string, error: AiGenerationError) => {
  const failure = callFailure(error);

  return new StoryModelCallError({ model, ...failure, message: failureMessage(failure) });
};
