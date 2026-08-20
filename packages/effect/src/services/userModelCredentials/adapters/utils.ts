import type { HttpBodyError } from "@effect/platform/HttpBody";
import type { RequestError, ResponseError } from "@effect/platform/HttpClientError";
import type { ParseError } from "effect/ParseResult";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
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
import { projectRequestFailure } from "#utils/safeErrorProjection";

export const wrapRequestEffectErrors = <A, E>(
  effect: Effect.Effect<A, ParseError | RequestError | ResponseError | HttpBodyError, E>,
) =>
  effect.pipe(
    Effect.catchTags({
      ParseError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToParseTokenResponseCause({
              originalError: Option.some(projectRequestFailure(e)),
            }),
          }),
        ),
      RequestError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToExecuteRequestCause({
              originalError: Option.some(projectRequestFailure(e)),
            }),
          }),
        ),
      ResponseError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToResponseCause({
              originalError: Option.some(projectRequestFailure(e)),
            }),
          }),
        ),
      HttpBodyError: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToCreateBodyCause({
              originalError: Option.some(projectRequestFailure(e)),
            }),
          }),
        ),
    }),
  );

export interface ValidateAuthorizationGrantOptions {
  readonly grant: AuthorizationGrant;
  readonly storedState: string;
}

export const validateAuthorizationGrant = Effect.fn(
  "userModelCredentials.adapters.utils.validateAuthorizationGrant",
)(function* ({ grant, storedState }: ValidateAuthorizationGrantOptions) {
  if (Option.isSome(grant.error)) {
    return yield* new UserModelCredentialsAdapterError({
      cause: new UserModelCredentialsAdapterSetupFailedCause({
        originalError: Option.some(new Error(grant.error.value)),
      }),
    });
  }

  if (!Option.exists(grant.state, (state) => state === storedState)) {
    return yield* new UserModelCredentialsAdapterError({
      cause: new UserModelCredentialsAdapterStateMismatchCause({
        originalError: Option.none(),
      }),
    });
  }

  return yield* Option.match(grant.code, {
    onNone: () =>
      Effect.fail(
        new UserModelCredentialsAdapterError({
          cause: new UserModelCredentialsAdapterMissingCodeCause({
            originalError: Option.none(),
          }),
        }),
      ),
    onSome: Effect.succeed,
  });
});
