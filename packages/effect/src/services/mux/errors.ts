import { HttpClientError } from "@effect/platform";
import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@mux/mux-node";
import { Match, Option, Schema } from "effect";

export const MuxOperation = Schema.Literal(
  "createDirectUpload",
  "retrieveDirectUpload",
  "cancelDirectUpload",
  "createAsset",
  "retrieveAsset",
  "deleteAsset",
  "signPlayback",
  "fetchTextTrack",
  "fetchThumbnail",
);
export type MuxOperation = typeof MuxOperation.Type;

export const MuxErrorReason = Schema.Literal(
  "RateLimited",
  "Upstream",
  "Network",
  "InvalidResponse",
  "NotFound",
);
export type MuxErrorReason = typeof MuxErrorReason.Type;

export class MuxError extends Schema.TaggedError<MuxError>()("MuxError", {
  operation: MuxOperation,
  reason: MuxErrorReason,
  retryable: Schema.Boolean,
  message: Schema.String,
}) {}

export class MuxConfigurationError extends Schema.TaggedError<MuxConfigurationError>()(
  "MuxConfigurationError",
  { message: Schema.String },
) {}

const HTTP_CLIENT_ERROR = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

const invalidResponse = (operation: MuxOperation) =>
  new MuxError({
    operation,
    reason: "InvalidResponse",
    retryable: false,
    message: `Mux ${operation} returned a response that could not be read`,
  });

const networkError = (operation: MuxOperation) =>
  new MuxError({
    operation,
    reason: "Network",
    retryable: true,
    message: `Mux ${operation} did not complete`,
  });

const statusError = (operation: MuxOperation, status: number) =>
  Match.value(status).pipe(
    Match.when(
      (code) => code < HTTP_CLIENT_ERROR,
      () => invalidResponse(operation),
    ),
    Match.when(
      HTTP_NOT_FOUND,
      () =>
        new MuxError({
          operation,
          reason: "NotFound",
          retryable: false,
          message: `Mux ${operation} found nothing to act on`,
        }),
    ),
    Match.when(
      HTTP_TOO_MANY_REQUESTS,
      () =>
        new MuxError({
          operation,
          reason: "RateLimited",
          retryable: true,
          message: `Mux rate limited ${operation}`,
        }),
    ),
    Match.when(
      (code) => code >= HTTP_SERVER_ERROR,
      (code) =>
        new MuxError({
          operation,
          reason: "Upstream",
          retryable: true,
          message: `Mux ${operation} failed with status ${code}`,
        }),
    ),
    Match.orElse(
      (code) =>
        new MuxError({
          operation,
          reason: "Upstream",
          retryable: false,
          message: `Mux rejected ${operation} with status ${code}`,
        }),
    ),
  );

export const toMuxError = (operation: MuxOperation) => (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Match.instanceOf(APIConnectionTimeoutError),
      () =>
        new MuxError({
          operation,
          reason: "Network",
          retryable: true,
          message: `Mux ${operation} timed out`,
        }),
    ),
    Match.when(Match.instanceOf(APIConnectionError), () => networkError(operation)),
    Match.when(Match.instanceOf(APIError), (apiError) =>
      Option.fromNullable(apiError.status).pipe(
        Option.match({
          onNone: () => invalidResponse(operation),
          onSome: (status) => statusError(operation, status),
        }),
      ),
    ),
    Match.when(Match.instanceOf(HttpClientError.ResponseError), (responseError) =>
      responseError.reason === "StatusCode"
        ? statusError(operation, responseError.response.status)
        : invalidResponse(operation),
    ),
    Match.when(Match.instanceOf(HttpClientError.RequestError), (requestError) =>
      requestError.reason === "Transport" ? networkError(operation) : invalidResponse(operation),
    ),
    Match.orElse(() => invalidResponse(operation)),
  );
