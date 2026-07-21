import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields, ReintersectApiValidationIssueSchema } from "./common";

/** The request path, query, headers, or body failed validation. */
export class ReintersectApiInvalidRequestError extends Schema.TaggedError<ReintersectApiInvalidRequestError>(
  "ReintersectApiInvalidRequestError",
)(
  "ReintersectApiInvalidRequestError",
  { ...commonErrorFields, issues: Schema.Array(ReintersectApiValidationIssueSchema) },
  HttpApiSchema.annotations({ status: 400 }),
) {}

/** A pagination cursor is invalid for the requested collection. */
export class ReintersectApiInvalidCursorError extends Schema.TaggedError<ReintersectApiInvalidCursorError>(
  "ReintersectApiInvalidCursorError",
)(
  "ReintersectApiInvalidCursorError",
  { ...commonErrorFields, cursor: Schema.optional(Schema.String) },
  HttpApiSchema.annotations({ status: 400 }),
) {}

/** The caller has exceeded an API rate limit. */
export class ReintersectApiRateLimitExceededError extends Schema.TaggedError<ReintersectApiRateLimitExceededError>(
  "ReintersectApiRateLimitExceededError",
)(
  "ReintersectApiRateLimitExceededError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 429 }),
) {}
