import { Schema } from "effect";

export class CliUserCodeCollisionError extends Schema.TaggedError<CliUserCodeCollisionError>()(
  "CliUserCodeCollisionError",
  {},
) {}

export class CliDeviceNotFoundError extends Schema.TaggedError<CliDeviceNotFoundError>()(
  "CliDeviceNotFoundError",
  {},
) {}

export class CliDeviceDecidedError extends Schema.TaggedError<CliDeviceDecidedError>()(
  "CliDeviceDecidedError",
  { decision: Schema.Literal("approved", "denied") },
) {}

export class CliApiKeyUnavailableError extends Schema.TaggedError<CliApiKeyUnavailableError>()(
  "CliApiKeyUnavailableError",
  {},
) {}

export class CliDeviceStorageError extends Schema.TaggedError<CliDeviceStorageError>()(
  "CliDeviceStorageError",
  {},
) {}

export class CliDeviceRateLimitedError extends Schema.TaggedError<CliDeviceRateLimitedError>()(
  "CliDeviceRateLimitedError",
  {},
) {}
