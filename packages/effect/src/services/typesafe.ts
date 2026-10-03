import {
  APIConnectionError,
  APIError,
  type Questions,
  RateLimitError,
  type SystemOneRequest,
  type SystemOneResult,
  TypeSafeClient,
  TypeSafeError,
} from "@typesafe-ai/sdk";
import { Config, Effect, Match, Option, Record, Redacted, Schema } from "effect";
import {
  TypeSafeConnectionCause,
  TypeSafeInvalidRequestCause,
  TypeSafeOverloadedCause,
  TypeSafeRateLimitedCause,
  TypeSafeRequestError,
  TypeSafeServerCause,
  TypeSafeUnauthorizedCause,
  TypeSafeUnavailableError,
} from "#errors/typesafe";

export type {
  ChoiceQuestion,
  ChoiceResponse,
  EntryType,
  NoulQuestion,
  NoulResponse,
  Questions,
  ScoreQuestion,
  ScoreResponse,
  SystemOneRequest,
  SystemOneResult,
} from "@typesafe-ai/sdk";
export { choice, noul, score } from "@typesafe-ai/sdk";

export const TYPESAFE_NO_TIMEOUT_MS = 2_147_483_647;

const OVERLOADED_STATUS = 529;
const UNAUTHORIZED_STATUS = 401;
const FORBIDDEN_STATUS = 403;
const REQUEST_TIMEOUT_STATUS = 408;
const SERVER_ERROR_STATUS = 500;

const REQUEST_FAILED_MESSAGE = "The TypeSafe System One request failed";
const NOT_CONFIGURED_MESSAGE = "TypeSafe is not configured";
const CLIENT_REJECTED_MESSAGE = "The TypeSafe client rejected its configuration";

export interface TypeSafeOperations {
  readonly isConfigured: boolean;
  readonly systemOne: <const Q extends Questions>(
    request: SystemOneRequest<Q>,
  ) => Effect.Effect<SystemOneResult<Q>, TypeSafeRequestError | TypeSafeUnavailableError>;
}

const statusCause = (error: APIError) =>
  Match.value(error.status).pipe(
    Match.when(OVERLOADED_STATUS, () => new TypeSafeOverloadedCause()),
    Match.whenOr(UNAUTHORIZED_STATUS, FORBIDDEN_STATUS, () => new TypeSafeUnauthorizedCause()),
    Match.when(
      (status) => status === REQUEST_TIMEOUT_STATUS || status >= SERVER_ERROR_STATUS,
      (status) => new TypeSafeServerCause({ status, message: error.message }),
    ),
    Match.orElse(() => new TypeSafeInvalidRequestCause({ message: error.message })),
  );

const requestCause = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Match.instanceOf(RateLimitError),
      ({ retryAfterMs }) =>
        new TypeSafeRateLimitedCause({ retryAfterMs: Option.fromNullable(retryAfterMs) }),
    ),
    Match.when(Match.instanceOf(APIError), statusCause),
    Match.when(
      Match.instanceOf(APIConnectionError),
      ({ message }) => new TypeSafeConnectionCause({ message }),
    ),
    Match.when(
      Match.instanceOf(TypeSafeError),
      ({ message }) => new TypeSafeInvalidRequestCause({ message }),
    ),
    Match.option,
  );

class UnexpectedClientFailure extends Schema.TaggedError<UnexpectedClientFailure>()(
  "UnexpectedClientFailure",
  { defect: Schema.Defect },
) {}

const requestFailure = (error: unknown) =>
  Option.match(requestCause(error), {
    onNone: () => new UnexpectedClientFailure({ defect: error }),
    onSome: (cause) => new TypeSafeRequestError({ message: REQUEST_FAILED_MESSAGE, cause }),
  });

const configuredTypeSafe = (client: TypeSafeClient): TypeSafeOperations => ({
  isConfigured: true,
  systemOne: <const Q extends Questions>(request: SystemOneRequest<Q>) =>
    Effect.tryPromise({
      try: (signal) => client.systemOne(request, { signal }),
      catch: requestFailure,
    }).pipe(
      Effect.catchTag("UnexpectedClientFailure", ({ defect }) => Effect.die(defect)),
      Effect.tap(({ usage }) =>
        Effect.annotateCurrentSpan({
          "typesafe.input_tokens": usage.input_tokens,
          "typesafe.output_tokens": usage.output_tokens,
        }),
      ),
      Effect.withSpan("typesafe.systemOne", {
        attributes: {
          "typesafe.model": request.model ?? client.defaultModel,
          "typesafe.question_count": Record.size(request.questions),
        },
      }),
    ),
});

const unconfiguredTypeSafe: TypeSafeOperations = {
  isConfigured: false,
  systemOne: () => Effect.fail(new TypeSafeUnavailableError({ message: NOT_CONFIGURED_MESSAGE })),
};

export class TypeSafe extends Effect.Service<TypeSafe>()("@reintersect/effect/services/TypeSafe", {
  effect: Effect.gen(function* () {
    const apiKey = yield* Config.option(Config.redacted("TYPESAFE_API_KEY"));
    const baseURL = yield* Config.option(Config.string("TYPESAFE_BASE_URL"));

    return yield* Option.match(apiKey, {
      onNone: () => Effect.succeed(unconfiguredTypeSafe),
      onSome: (key) =>
        Effect.try({
          try: () =>
            new TypeSafeClient({
              apiKey: Redacted.value(key),
              baseURL: Option.getOrUndefined(baseURL),
              retry: { maxRetries: 0 },
              timeout: TYPESAFE_NO_TIMEOUT_MS,
              logLevel: "off",
            }),
          catch: () => new TypeSafeUnavailableError({ message: CLIENT_REJECTED_MESSAGE }),
        }).pipe(Effect.map(configuredTypeSafe)),
    });
  }),
}) {}
