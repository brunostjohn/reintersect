import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaConnectionError, PrismaTransactionConflictError } from "@reintersect/database";
import {
  AppInteractiveDeliveryError,
  IntegrationBlockRenderInvalidError,
} from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { internalError, reintersectApiErrorFields } from "#public/errors";

const AppApiUnavailableFailure = Schema.Union(
  AppInteractiveDeliveryError,
  IntegrationBlockRenderInvalidError,
  Schema.instanceOf(PrismaConnectionError),
  Schema.instanceOf(PrismaTransactionConflictError),
);

interface TaggedFailure {
  readonly _tag: string;
}

interface WireFailure {
  readonly _tag: `ReintersectApi${string}` | `ReintersectApp${string}`;
}

const isUnavailableFailure = Schema.is(AppApiUnavailableFailure);

const unexpectedFailure = (failure: TaggedFailure) =>
  Effect.logWarning("An app API request failed", { reason: failure._tag }).pipe(
    Effect.zipRight(
      Effect.fail(
        isUnavailableFailure(failure)
          ? new ReintersectApiServiceUnavailableError(
              reintersectApiErrorFields("The app or Reintersect could not complete the request."),
            )
          : internalError("The request could not be completed."),
      ),
    ),
  );

export const sanitizeAppApiFailures =
  <W, I>(endpointErrors: Schema.Schema<W, I>) =>
  <A, E extends TaggedFailure, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.catchIf(
      effect,
      (failure): failure is Exclude<E, WireFailure> => !Schema.is(endpointErrors)(failure),
      unexpectedFailure,
    );
