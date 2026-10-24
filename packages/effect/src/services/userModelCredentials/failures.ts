import type {
  ModelAccountConnectedPersonallyError,
  UserModelCredentialsAdapterError,
  UserModelCredentialsProviderError,
  WorkspaceModelAccountLimitError,
} from "#errors/index";
import { Effect, Match, Option } from "effect";
import {
  type ModelOauthError,
  ModelOauthGrantRejected,
  ModelOauthInvalidGrant,
  ModelOauthProviderUnreachable,
  ModelOauthSessionExpired,
} from "#errors/index";

export type UserModelCredentialsFailure =
  | UserModelCredentialsAdapterError
  | UserModelCredentialsProviderError;

const hasAdapterCause = (failure: UserModelCredentialsFailure, cause: string) =>
  failure._tag === "UserModelCredentialsAdapterError" && failure.cause._tag === cause;

export const isDeviceAuthUnavailable = (failure: UserModelCredentialsFailure) =>
  hasAdapterCause(failure, "UserModelCredentialsAdapterDeviceAuthUnavailableCause");

export const isMalformedGrant = (failure: UserModelCredentialsFailure) =>
  hasAdapterCause(failure, "UserModelCredentialsAdapterFailedToParseCallbackUrlCause") ||
  hasAdapterCause(failure, "UserModelCredentialsAdapterMissingCodeCause") ||
  hasAdapterCause(failure, "UserModelCredentialsAdapterStateMismatchCause");

export const isGrantRejected = (failure: UserModelCredentialsFailure) =>
  hasAdapterCause(failure, "UserModelCredentialsAdapterSetupFailedCause") ||
  hasAdapterCause(failure, "UserModelCredentialsAdapterFailedToResponseCause");

export const isSessionExpired = (failure: UserModelCredentialsFailure) =>
  (failure._tag === "UserModelCredentialsProviderError" &&
    failure.cause._tag === "UserModelCredentialsProviderStateNotFoundCause") ||
  hasAdapterCause(failure, "UserModelCredentialsAdapterDeviceCodeExpiredCause");

export const isProviderUnreachable = (failure: UserModelCredentialsFailure) =>
  hasAdapterCause(failure, "UserModelCredentialsAdapterFailedToExecuteRequestCause") ||
  hasAdapterCause(failure, "UserModelCredentialsAdapterFailedToParseTokenResponseCause");

export const toModelOauthError = (
  failure: UserModelCredentialsFailure,
): Option.Option<ModelOauthError> =>
  Match.value(failure).pipe(
    Match.when(isMalformedGrant, () => Option.some(new ModelOauthInvalidGrant())),
    Match.when(isGrantRejected, () => Option.some(new ModelOauthGrantRejected())),
    Match.when(isSessionExpired, () => Option.some(new ModelOauthSessionExpired())),
    Match.when(isProviderUnreachable, () => Option.some(new ModelOauthProviderUnreachable())),
    Match.orElse(() => Option.none()),
  );

const refineFailure = (failure: UserModelCredentialsFailure) =>
  Option.match(toModelOauthError(failure), {
    onNone: () => Effect.die(failure),
    onSome: Effect.fail,
  });

export const refineModelOauthFailure = <A, R>(
  effect: Effect.Effect<
    A,
    | UserModelCredentialsFailure
    | WorkspaceModelAccountLimitError
    | ModelAccountConnectedPersonallyError,
    R
  >,
) =>
  effect.pipe(
    Effect.catchTags({
      UserModelCredentialsAdapterError: refineFailure,
      UserModelCredentialsProviderError: refineFailure,
    }),
  );
