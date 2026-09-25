import { Data, Schema } from "effect";

/** Schema for the property/index path attached to an SDK error. */
export const ReintersectSdkErrorPathSchema = Schema.Data(
  Schema.Array(Schema.Union(Schema.String, Schema.JsonNumber)),
);

const common = {
  message: Schema.String,
  path: ReintersectSdkErrorPathSchema,
};

/** No API key was configured or available in the environment. */
export class ReintersectSdkMissingApiKeyError extends Schema.TaggedError<ReintersectSdkMissingApiKeyError>()(
  "ReintersectSdkMissingApiKeyError",
  common,
) {}

/** No global or explicitly configured Fetch implementation is available. */
export class ReintersectSdkMissingFetchError extends Schema.TaggedError<ReintersectSdkMissingFetchError>()(
  "ReintersectSdkMissingFetchError",
  common,
) {}

/** A client configuration value is malformed. */
export class ReintersectSdkInvalidConfigurationError extends Schema.TaggedError<ReintersectSdkInvalidConfigurationError>()(
  "ReintersectSdkInvalidConfigurationError",
  {
    ...common,
    field: Schema.Literal("baseUrl", "url"),
    value: Schema.String,
  },
) {}

/** An operation input could not be encoded for transport. */
export class ReintersectSdkInvalidInputError extends Schema.TaggedError<ReintersectSdkInvalidInputError>()(
  "ReintersectSdkInvalidInputError",
  common,
) {}

/** A network request failed before a valid API response was received. */
export class ReintersectSdkNetworkError extends Schema.TaggedError<ReintersectSdkNetworkError>()(
  "ReintersectSdkNetworkError",
  {
    ...common,
    method: Schema.String,
    url: Schema.String,
  },
) {}

/** An SDK operation exceeded its configured timeout. */
export class ReintersectSdkTimeoutError extends Schema.TaggedError<ReintersectSdkTimeoutError>()(
  "ReintersectSdkTimeoutError",
  {
    ...common,
    operation: Schema.String,
    timeoutMilliseconds: Schema.JsonNumber,
  },
) {}

/** The server returned a response that does not match the SDK contract. */
export class ReintersectSdkInvalidResponseError extends Schema.TaggedError<ReintersectSdkInvalidResponseError>()(
  "ReintersectSdkInvalidResponseError",
  {
    ...common,
    reason: Schema.Literal("invalid-body", "request-encoding", "unexpected-status"),
    status: Schema.optional(Schema.JsonNumber),
  },
) {}

/** An embedded image or file source cannot be converted into an upload. */
export class ReintersectSdkUnreadableAssetSourceError extends Schema.TaggedError<ReintersectSdkUnreadableAssetSourceError>()(
  "ReintersectSdkUnreadableAssetSourceError",
  {
    ...common,
    assetName: Schema.String,
    reason: Schema.Literal("blob-construction", "multipart-construction", "multipart-unavailable"),
  },
) {}

/** The app stream URL is unknown or its token does not match. */
export class ReintersectStreamInvalidTokenError extends Schema.TaggedError<ReintersectStreamInvalidTokenError>()(
  "ReintersectStreamInvalidTokenError",
  common,
) {}

/** The app stream was revoked and no longer accepts events. */
export class ReintersectStreamRevokedError extends Schema.TaggedError<ReintersectStreamRevokedError>()(
  "ReintersectStreamRevokedError",
  common,
) {}

/** The app stream received too many events; retry after the given number of seconds. */
export class ReintersectStreamRateLimitedError extends Schema.TaggedError<ReintersectStreamRateLimitedError>()(
  "ReintersectStreamRateLimitedError",
  {
    ...common,
    retryAfterSeconds: Schema.optional(Schema.JsonNumber),
  },
) {}

/** The app stream rejected the event content. `message` explains why. */
export class ReintersectStreamInvalidPayloadError extends Schema.TaggedError<ReintersectStreamInvalidPayloadError>()(
  "ReintersectStreamInvalidPayloadError",
  common,
) {}

/** The app stream event exceeded the request size limit. */
export class ReintersectStreamPayloadTooLargeError extends Schema.TaggedError<ReintersectStreamPayloadTooLargeError>()(
  "ReintersectStreamPayloadTooLargeError",
  common,
) {}

/** Runtime schema and union for errors returned by an app stream. */
export const ReintersectStreamError = Schema.Union(
  ReintersectStreamInvalidTokenError,
  ReintersectStreamRevokedError,
  ReintersectStreamRateLimitedError,
  ReintersectStreamInvalidPayloadError,
  ReintersectStreamPayloadTooLargeError,
);
export type ReintersectStreamError = Schema.Schema.Type<typeof ReintersectStreamError>;

/** Runtime schema and union for all SDK configuration errors. */
export const ReintersectSdkConfigurationError = Schema.Union(
  ReintersectSdkMissingApiKeyError,
  ReintersectSdkMissingFetchError,
  ReintersectSdkInvalidConfigurationError,
);
export type ReintersectSdkConfigurationError = Schema.Schema.Type<
  typeof ReintersectSdkConfigurationError
>;

/** Runtime schema and union for request/response transport errors. */
export const ReintersectSdkTransportError = Schema.Union(
  ReintersectSdkInvalidInputError,
  ReintersectSdkNetworkError,
  ReintersectSdkTimeoutError,
  ReintersectSdkInvalidResponseError,
);
export type ReintersectSdkTransportError = Schema.Schema.Type<typeof ReintersectSdkTransportError>;

/** Runtime schema and union for asset preparation errors. */
export const ReintersectSdkAssetError = Schema.Union(ReintersectSdkUnreadableAssetSourceError);
export type ReintersectSdkAssetError = Schema.Schema.Type<typeof ReintersectSdkAssetError>;

/** Runtime schema and union for every SDK-owned error. */
export const ReintersectSdkClientError = Schema.Union(
  ReintersectSdkConfigurationError,
  ReintersectSdkTransportError,
  ReintersectSdkAssetError,
);
export type ReintersectSdkClientError = Schema.Schema.Type<typeof ReintersectSdkClientError>;

/** Property/index path attached to an SDK error. */
export type ReintersectSdkErrorPath = Schema.Schema.Type<typeof ReintersectSdkErrorPathSchema>;

export const reintersectSdkErrorFields = (
  message: string,
  path: ReadonlyArray<number | string> = [],
) => ({ message, path: Data.array(path) });
