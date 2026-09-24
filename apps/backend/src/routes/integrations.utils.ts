import type {
  IntegrationAdapterError,
  IntegrationProviderError,
  RedisError,
} from "@reintersect/effect/errors";
import type { IntegrationCallbackReason, IntegrationProviderValue } from "#schema/integrations";
import { Effect, Match } from "effect";
import {
  IntegrationError,
  IntegrationGrantRejectedCause,
  IntegrationNotConfiguredCause,
  IntegrationReauthenticationRequiredCause,
  IntegrationUpstreamCause,
  UnauthorizedError,
} from "#errors/index";

export {
  integrationToolkitSlug as toolkitSlugForProvider,
  memberIntegrationProviderFromSlug as providerFromSlug,
} from "@reintersect/effect/schema";

export const requireAdminOrOwner = (member: { readonly role: string }) =>
  member.role === "admin" || member.role === "owner"
    ? Effect.void
    : Effect.fail(
        new UnauthorizedError({
          message: "Only workspace admins and owners can manage workspace integrations",
        }),
      );

type IntegrationFailureCauseTag =
  | IntegrationAdapterError["cause"]["_tag"]
  | IntegrationProviderError["cause"]["_tag"];

const reasonForCause = Match.type<IntegrationFailureCauseTag>().pipe(
  Match.withReturnType<IntegrationCallbackReason>(),
  Match.whenOr(
    "IntegrationAdapterMisconfiguredCause",
    "IntegrationMisconfiguredCause",
    () => "integration-not-configured",
  ),
  Match.when("IntegrationProviderRejectedGrantCause", () => "integration-rejected"),
  Match.whenOr(
    "IntegrationStateMismatchCause",
    "IntegrationMissingCodeCause",
    () => "integration-state-mismatch",
  ),
  Match.when("IntegrationSetupStateNotFoundCause", () => "integration-session-expired"),
  Match.orElse(() => "integration-unavailable"),
);

export const callbackReasonFor = (
  error: IntegrationAdapterError | IntegrationProviderError | RedisError,
): IntegrationCallbackReason =>
  error._tag === "RedisError" ? "integration-unavailable" : reasonForCause(error.cause._tag);

export interface DescribeIntegrationFailureOptions {
  readonly provider: IntegrationProviderValue;
  readonly operation: string;
  readonly error: IntegrationAdapterError | IntegrationProviderError;
}

export const describeIntegrationFailure = ({
  provider,
  operation,
  error,
}: DescribeIntegrationFailureOptions) =>
  Match.value(error.cause._tag).pipe(
    Match.whenOr(
      "IntegrationAdapterMisconfiguredCause",
      "IntegrationMisconfiguredCause",
      () =>
        new IntegrationError({
          message: "This integration is not configured yet",
          cause: new IntegrationNotConfiguredCause({ provider }),
        }),
    ),
    Match.whenOr(
      "IntegrationProviderRejectedGrantCause",
      "IntegrationStateMismatchCause",
      "IntegrationMissingCodeCause",
      "IntegrationSetupStateNotFoundCause",
      () =>
        new IntegrationError({
          message: "The authorization attempt could not be completed",
          cause: new IntegrationGrantRejectedCause({ provider }),
        }),
    ),
    Match.when(
      "IntegrationRefreshRejectedCause",
      () =>
        new IntegrationError({
          message: "This connection needs to be reconnected",
          cause: new IntegrationReauthenticationRequiredCause({ provider }),
        }),
    ),
    Match.orElse(
      () =>
        new IntegrationError({
          message: "This integration is unavailable right now",
          cause: new IntegrationUpstreamCause({ provider, operation }),
        }),
    ),
  );

export interface MapIntegrationFailureOptions {
  readonly provider: IntegrationProviderValue;
  readonly operation: string;
}

export const mapIntegrationFailure =
  ({ provider, operation }: MapIntegrationFailureOptions) =>
  <A, R>(
    effect: Effect.Effect<A, IntegrationAdapterError | IntegrationProviderError | RedisError, R>,
  ) =>
    effect.pipe(
      Effect.tapError((error) =>
        Effect.logError("An owned integration operation failed", {
          provider,
          operation,
          errorTag: error._tag,
          causeTag: error.cause._tag,
          cause: error.cause,
        }),
      ),
      Effect.catchTags({
        IntegrationAdapterError: (error) =>
          Effect.fail(describeIntegrationFailure({ provider, operation, error })),
        IntegrationProviderError: (error) =>
          Effect.fail(describeIntegrationFailure({ provider, operation, error })),
        RedisError: () =>
          Effect.fail(
            new IntegrationError({
              message: "This integration is unavailable right now",
              cause: new IntegrationUpstreamCause({ provider, operation }),
            }),
          ),
      }),
    );
