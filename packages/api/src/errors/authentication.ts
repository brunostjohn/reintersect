import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "./common";

/** The request did not include a bearer API key. */
export class ReintersectApiKeyMissingError extends Schema.TaggedError<ReintersectApiKeyMissingError>(
  "ReintersectApiKeyMissingError",
)("ReintersectApiKeyMissingError", commonErrorFields, HttpApiSchema.annotations({ status: 401 })) {}

/** The supplied API key is invalid or has been revoked. */
export class ReintersectApiKeyInvalidError extends Schema.TaggedError<ReintersectApiKeyInvalidError>(
  "ReintersectApiKeyInvalidError",
)("ReintersectApiKeyInvalidError", commonErrorFields, HttpApiSchema.annotations({ status: 401 })) {}

/** The supplied API key has expired. */
export class ReintersectApiKeyExpiredError extends Schema.TaggedError<ReintersectApiKeyExpiredError>(
  "ReintersectApiKeyExpiredError",
)(
  "ReintersectApiKeyExpiredError",
  { ...commonErrorFields, expiredAt: Schema.optional(Schema.String) },
  HttpApiSchema.annotations({ status: 401 }),
) {}
