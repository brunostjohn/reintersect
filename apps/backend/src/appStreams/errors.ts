import { Match, Schema } from "effect";

export class AppStreamInvalidTokenError extends Schema.TaggedError<AppStreamInvalidTokenError>()(
  "AppStreamInvalidTokenError",
  {},
) {}

export class AppStreamInvalidSignatureError extends Schema.TaggedError<AppStreamInvalidSignatureError>()(
  "AppStreamInvalidSignatureError",
  {},
) {}

export class AppStreamRevokedError extends Schema.TaggedError<AppStreamRevokedError>()(
  "AppStreamRevokedError",
  {},
) {}

export class AppStreamRateLimitedError extends Schema.TaggedError<AppStreamRateLimitedError>()(
  "AppStreamRateLimitedError",
  { retryAfterSeconds: Schema.Int },
) {}

export class AppStreamPayloadTooLargeError extends Schema.TaggedError<AppStreamPayloadTooLargeError>()(
  "AppStreamPayloadTooLargeError",
  {},
) {}

export const AppStreamInvalidPayloadReason = Schema.Literal(
  "invalid-json",
  "unsupported-content-type",
  "unrecognized-payload",
  "invalid-document",
  "unsupported-node",
  "empty",
);

export class AppStreamInvalidPayloadError extends Schema.TaggedError<AppStreamInvalidPayloadError>()(
  "AppStreamInvalidPayloadError",
  { reason: AppStreamInvalidPayloadReason },
) {}

export class AppStreamNotFoundError extends Schema.TaggedError<AppStreamNotFoundError>()(
  "AppStreamNotFoundError",
  {},
) {}

export type AppStreamError =
  | AppStreamInvalidTokenError
  | AppStreamInvalidSignatureError
  | AppStreamRevokedError
  | AppStreamRateLimitedError
  | AppStreamPayloadTooLargeError
  | AppStreamInvalidPayloadError
  | AppStreamNotFoundError;

export const appStreamErrorStatus = (error: AppStreamError) =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      AppStreamInvalidTokenError: () => 403,
      AppStreamInvalidSignatureError: () => 403,
      AppStreamRevokedError: () => 410,
      AppStreamRateLimitedError: () => 429,
      AppStreamPayloadTooLargeError: () => 413,
      AppStreamInvalidPayloadError: () => 400,
      AppStreamNotFoundError: () => 404,
    }),
  );
