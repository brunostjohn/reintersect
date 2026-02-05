import { Schema } from "effect";

export class BetterAuthClientError extends Schema.TaggedError<BetterAuthClientError>(
  "BetterAuthClientError",
)("@reintersect/dashboard/lib/effect/errors/betterAuth/BetterAuthClientError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Unknown),
}) {}
