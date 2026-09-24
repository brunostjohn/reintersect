import type { GranolaError } from "#services/granola/index";
import type { SafeErrorProjection } from "#utils/safeErrorProjection";
import { Effect, Option } from "effect";
import { IntegrationAdapterError, IntegrationFailedToExecuteRequestCause } from "#errors/index";
import { rejectedGrant } from "#services/integrations/adapters/utils";

export const granolaAdapterError = (error: GranolaError) => {
  const { endpoint, status } = error;

  return new IntegrationAdapterError({
    cause: new IntegrationFailedToExecuteRequestCause({
      originalError: Option.some({
        tag: error._tag,
        description: `Granola refused ${endpoint}`,
        ...(status === undefined ? {} : { status }),
      } satisfies SafeErrorProjection),
      ...(status === undefined ? {} : { status }),
    }),
  });
};

export const asGranolaAdapterFailure = <A, R>(effect: Effect.Effect<A, GranolaError, R>) =>
  Effect.mapError(effect, granolaAdapterError);

const REFUSED_TAGS = ["GranolaUnauthorizedError", "GranolaForbiddenError"];

export const granolaConnectError = (error: GranolaError) =>
  REFUSED_TAGS.includes(error._tag)
    ? rejectedGrant("Granola refused the workspace API key")
    : granolaAdapterError(error);

export const asGranolaConnectFailure = <A, R>(effect: Effect.Effect<A, GranolaError, R>) =>
  Effect.mapError(effect, granolaConnectError);
