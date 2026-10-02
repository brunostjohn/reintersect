import { Schema } from "effect";

export class BenchUsageError extends Schema.TaggedError<BenchUsageError>()("BenchUsageError", {
  message: Schema.String,
}) {}

export class BenchBrowserError extends Schema.TaggedError<BenchBrowserError>()(
  "BenchBrowserError",
  { operation: Schema.String, message: Schema.String },
) {}

export class BenchNavigationError extends Schema.TaggedError<BenchNavigationError>()(
  "BenchNavigationError",
  {
    target: Schema.Literal("preview", "local"),
    expectedHost: Schema.String,
    landedHost: Schema.String,
    status: Schema.NullOr(Schema.Number),
    message: Schema.String,
  },
) {}

export const causeMessage = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);
