import type { IntegrationProvider } from "@reintersect/database";
import type { RedisError } from "#errors/index";
import { Effect, Option } from "effect";
import {
  IntegrationAdapterError,
  IntegrationAdapterMisconfiguredCause,
  IntegrationDBConnectionCause,
  IntegrationFailedToBuildAuthorizeUrlCause,
  IntegrationFailedToGeneratePKCECause,
  IntegrationMisconfiguredCause,
  IntegrationMissingCodeCause,
  IntegrationProviderError,
  type IntegrationProviderRejectedGrantCause,
  IntegrationRedisCause,
  IntegrationRefreshRejectedCause,
  IntegrationSetupStateNotFoundCause,
} from "#errors/index";
import { memberIntegrationProvider } from "#services/integrations/utils";
import { generateState } from "#utils/pkce";

export const dbFailure = (error: unknown) =>
  new IntegrationProviderError({
    cause: new IntegrationDBConnectionCause({ originalError: Option.some(error) }),
  });

export const redisFailure = (error: RedisError) =>
  new IntegrationProviderError({
    cause: new IntegrationRedisCause({ originalError: Option.some(error) }),
  });

export const sessionMissing = () =>
  new IntegrationProviderError({
    cause: new IntegrationSetupStateNotFoundCause({ originalError: Option.none() }),
  });

export const pkceFailure = (error: unknown) =>
  new IntegrationProviderError({
    cause: new IntegrationFailedToGeneratePKCECause({ originalError: Option.some(error) }),
  });

export const refreshRejected = (error: IntegrationAdapterError) =>
  new IntegrationAdapterError({
    cause: new IntegrationRefreshRejectedCause({ originalError: error.cause.originalError }),
  });

export const misconfigured = (error: unknown) =>
  new IntegrationAdapterError({
    cause: new IntegrationAdapterMisconfiguredCause({ originalError: Option.some(error) }),
  });

export const requireMemberProvider = (provider: IntegrationProvider) =>
  memberIntegrationProvider(provider).pipe(
    Effect.mapError(() =>
      misconfigured(new Error(`${provider} does not connect for a single member`)),
    ),
  );

export const providerMisconfigured = (error: unknown) =>
  new IntegrationProviderError({
    cause: new IntegrationMisconfiguredCause({ originalError: Option.some(error) }),
  });

export const authorizeUrlFailure = (error: unknown) =>
  new IntegrationAdapterError({
    cause: new IntegrationFailedToBuildAuthorizeUrlCause({ originalError: Option.some(error) }),
  });

export const missingCode = () =>
  new IntegrationAdapterError({
    cause: new IntegrationMissingCodeCause({ originalError: Option.none() }),
  });

export const isRejectedGrant = (
  error: IntegrationAdapterError,
): error is IntegrationAdapterError & { readonly cause: IntegrationProviderRejectedGrantCause } =>
  error.cause._tag === "IntegrationProviderRejectedGrantCause";

export const generateOAuthState = Effect.try({ try: () => generateState(), catch: pkceFailure });
