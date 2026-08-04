import type { HttpBodyError } from "@effect/platform/HttpBody";
import type { RequestError, ResponseError } from "@effect/platform/HttpClientError";
import type { ParseError } from "effect/ParseResult";
import { Effect, Option } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToCreateBodyCause,
  UserModelCredentialsAdapterFailedToExecuteRequestCause,
  UserModelCredentialsAdapterFailedToParseTokenResponseCause,
  UserModelCredentialsAdapterFailedToResponseCause,
  UserModelCredentialsAdapterMissingCodeCause,
  UserModelCredentialsAdapterSetupFailedCause,
  UserModelCredentialsAdapterStateMismatchCause,
} from "#errors/index";

export const wrapRequestEffectErrors = <A, E>(
  effect: Effect.Effect<A, ParseError | RequestError | ResponseError | HttpBodyError, E>,
) =>
  effect.pipe(
    Effect.catchTags({
      ParseError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToParseTokenResponseCause({
              originalError: Option.some(e),
            }),
          }),
        ),
      RequestError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToExecuteRequestCause({
              originalError: Option.some(e),
            }),
          }),
        ),
      ResponseError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToResponseCause({
              originalError: Option.some(e),
            }),
          }),
        ),
      HttpBodyError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToCreateBodyCause({
              originalError: Option.some(e),
            }),
          }),
        ),
    }),
  );

export interface ValidateCallbackResponseOptions {
  state?: string;
  storedState: string;
  code?: string;
  error?: string;
}

export const validateCallbackResponse = Effect.fn(
  "userModelCredentials.adapters.utils.validateCallbackResponse",
)(function* ({ state, storedState, code, error }: ValidateCallbackResponseOptions) {
  if (state !== storedState) {
    return yield* Effect.fail(
      new UserModelCredentialsAdapterError({
        cause: new UserModelCredentialsAdapterStateMismatchCause({
          originalError: Option.none(),
        }),
      }),
    );
  }

  if (!code) {
    return yield* Effect.fail(
      new UserModelCredentialsAdapterError({
        cause: new UserModelCredentialsAdapterMissingCodeCause({
          originalError: Option.none(),
        }),
      }),
    );
  }

  if (error) {
    return yield* Effect.fail(
      new UserModelCredentialsAdapterError({
        cause: new UserModelCredentialsAdapterSetupFailedCause({
          originalError: Option.some(new Error(error)),
        }),
      }),
    );
  }
});
