import type { HttpApp } from "@effect/platform";
import {
  HttpApiBuilder,
  type HttpApiError,
  HttpLayerRouter,
  HttpServerResponse,
} from "@effect/platform";
import {
  makeReintersectApiValidationIssue,
  ReintersectApi,
  ReintersectApiInvalidRequestError,
} from "@reintersect/api";
import { Array, Cause, Effect } from "effect";
import { internalError, reintersectApiErrorFields } from "#public/errors";

export const isSafePathPart = (part: PropertyKey): part is string | number =>
  typeof part === "string" || (typeof part === "number" && Number.isFinite(part));

const invalidRequest = ({ issues }: HttpApiError.HttpApiDecodeError) =>
  new ReintersectApiInvalidRequestError({
    ...reintersectApiErrorFields("The request did not match the expected shape."),
    issues: Array.map(issues, (issue) =>
      makeReintersectApiValidationIssue(
        "The request value is invalid.",
        Array.filter(issue.path, isSafePathPart),
      ),
    ),
  });

export const handleReintersectApiDecodeError = Effect.fn("reintersectApi.request.decodeError")(
  function* (
    httpApp: HttpApp.Default<ReintersectApiInvalidRequestError | HttpApiError.HttpApiDecodeError>,
  ) {
    return yield* httpApp.pipe(
      Effect.catchTag("HttpApiDecodeError", (error) => Effect.fail(invalidRequest(error))),
    );
  },
);

const handleRequest = Effect.fn("reintersectApi.request.handle")(function* <E, R>(
  httpApp: HttpApp.Default<E, R>,
) {
  return yield* httpApp.pipe(
    Effect.catchAllCause((cause) =>
      Effect.if(Cause.isInterruptedOnly(cause), {
        onTrue: () => Effect.failCause(cause),
        onFalse: () =>
          Effect.logError("Unhandled public API request failure", {
            cause: Cause.pretty(cause),
          }).pipe(
            Effect.zipRight(
              HttpServerResponse.json(internalError(), { status: 500 }).pipe(Effect.orDie),
            ),
          ),
      }),
    ),
    Effect.withSpan("reintersectApi.request"),
  );
});

export const ReintersectApiDecodeMiddlewareLive = HttpApiBuilder.middleware(
  ReintersectApi,
  handleReintersectApiDecodeError,
);

export const ReintersectApiRequestMiddlewareLive = HttpLayerRouter.middleware(handleRequest).layer;
