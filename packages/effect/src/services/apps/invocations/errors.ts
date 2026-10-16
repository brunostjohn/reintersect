import { Schema } from "effect";

export const AppInvocationRejectionReason = Schema.Literal("missing", "invalid", "unavailable");

export class AppInvocationRejectedError extends Schema.TaggedError<AppInvocationRejectedError>()(
  "AppInvocationRejectedError",
  {
    reason: AppInvocationRejectionReason,
    option: Schema.optional(Schema.String),
  },
) {}

export class AppInvocationNotFoundError extends Schema.TaggedError<AppInvocationNotFoundError>()(
  "AppInvocationNotFoundError",
  { invocationId: Schema.String },
) {}

export class AppInvocationExpiredError extends Schema.TaggedError<AppInvocationExpiredError>()(
  "AppInvocationExpiredError",
  {},
) {}

export class AppInvocationPendingError extends Schema.TaggedError<AppInvocationPendingError>()(
  "AppInvocationPendingError",
  { invocationId: Schema.String },
) {}

export class AppInvocationClosedError extends Schema.TaggedError<AppInvocationClosedError>()(
  "AppInvocationClosedError",
  { invocationId: Schema.String },
) {}

export class AppInvocationUpdateRateLimitedError extends Schema.TaggedError<AppInvocationUpdateRateLimitedError>()(
  "AppInvocationUpdateRateLimitedError",
  { invocationId: Schema.String, retryAfterMs: Schema.Number },
) {}

export class AppInvocationVisibilityMismatchError extends Schema.TaggedError<AppInvocationVisibilityMismatchError>()(
  "AppInvocationVisibilityMismatchError",
  { invocationId: Schema.String },
) {}

export class AppInvocationBlockMismatchError extends Schema.TaggedError<AppInvocationBlockMismatchError>()(
  "AppInvocationBlockMismatchError",
  { invocationId: Schema.String },
) {}
