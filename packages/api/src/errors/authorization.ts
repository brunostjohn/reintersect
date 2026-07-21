import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "./common";

/** The API key lacks the access level required by the operation. */
export class ReintersectApiInsufficientAccessError extends Schema.TaggedError<ReintersectApiInsufficientAccessError>(
  "ReintersectApiInsufficientAccessError",
)(
  "ReintersectApiInsufficientAccessError",
  { ...commonErrorFields, required: Schema.Literal("readWrite") },
  HttpApiSchema.annotations({ status: 403 }),
) {}

/** The member associated with the API key is inactive. */
export class ReintersectApiMemberInactiveError extends Schema.TaggedError<ReintersectApiMemberInactiveError>(
  "ReintersectApiMemberInactiveError",
)(
  "ReintersectApiMemberInactiveError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 403 }),
) {}

/** The workspace needs an active subscription for API access. */
export class ReintersectApiSubscriptionRequiredError extends Schema.TaggedError<ReintersectApiSubscriptionRequiredError>(
  "ReintersectApiSubscriptionRequiredError",
)(
  "ReintersectApiSubscriptionRequiredError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 402 }),
) {}
