import type { ReintersectDocumentRenderError } from "@reintersect/jsx";
import type {
  ReintersectSdkInvalidInputError,
  ReintersectSdkUnreadableAssetSourceError,
} from "#errors";
import type {
  ReintersectAppConfigurationError,
  ReintersectAppDeliveryInvalidError,
  ReintersectAppHandlerFailedError,
  ReintersectAppPieceUnknownError,
  ReintersectAppSchemaRejectedError,
  ReintersectAppSignatureError,
  ReintersectAppViewInvalidError,
} from "./errors";
import { Array, Effect, Match, Predicate } from "effect";

const SERVER_TARGETS: ReadonlyArray<string> = ["config", "env", "result"];

export type ReintersectAppDeliveryError =
  | ReintersectAppConfigurationError
  | ReintersectAppDeliveryInvalidError
  | ReintersectAppHandlerFailedError
  | ReintersectAppPieceUnknownError
  | ReintersectAppSchemaRejectedError
  | ReintersectAppSignatureError
  | ReintersectAppViewInvalidError
  | ReintersectDocumentRenderError
  | ReintersectSdkInvalidInputError
  | ReintersectSdkUnreadableAssetSourceError;

interface WireError {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly issues?: ReadonlyArray<string>;
}

export const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

export const notFound = () =>
  jsonResponse(404, { error: { code: "not_found", message: "Not found." } });

const wireError = (error: ReintersectAppDeliveryError): WireError =>
  Match.value(error).pipe(
    Match.tag("ReintersectAppSignatureError", ({ message }) => ({
      status: 401,
      code: "signature_invalid",
      message,
    })),
    Match.tag("ReintersectAppDeliveryInvalidError", ({ message, reason }) => ({
      status: reason === "too-large" ? 413 : 400,
      code: "delivery_invalid",
      message,
    })),
    Match.tag("ReintersectAppPieceUnknownError", ({ message, piece }) => ({
      status: 422,
      code: `unknown_${piece}`,
      message,
    })),
    Match.tag("ReintersectAppSchemaRejectedError", ({ issues, message, target }) =>
      Array.contains(SERVER_TARGETS, target)
        ? { status: 500, code: `invalid_${target}`, message }
        : { status: 422, code: `invalid_${target}`, message, issues },
    ),
    Match.tag("ReintersectAppConfigurationError", ({ message }) => ({
      status: 500,
      code: "configuration",
      message,
    })),
    Match.tag("ReintersectAppHandlerFailedError", ({ message }) => ({
      status: 500,
      code: "handler_failed",
      message,
    })),
    Match.orElse(({ message }) => ({ status: 500, code: "render_failed", message })),
  );

export const errorResponse = (error: ReintersectAppDeliveryError) => {
  const { status, ...body } = wireError(error);

  return jsonResponse(status, { error: body });
};

export const logFailure = (label: string) => (error: ReintersectAppDeliveryError) =>
  Effect.logWarning(label, error.message).pipe(
    Effect.annotateLogs({ error: error._tag }),
    Effect.zipRight(
      Predicate.hasProperty(error, "cause") && error.cause !== undefined
        ? Effect.logError(`${label} with`, error.cause)
        : Effect.void,
    ),
  );
