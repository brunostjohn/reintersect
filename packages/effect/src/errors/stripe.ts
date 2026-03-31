import { Schema } from "effect";

export class StripeCreateClientCause extends Schema.TaggedError<StripeCreateClientCause>(
  "StripeCreateClientCause",
)("StripeCreateClientCause", {
  originalError: Schema.Unknown,
  message: Schema.String,
  method: Schema.String,
}) {}

export class StripeRetrieveSubscriptionCause extends Schema.TaggedError<StripeRetrieveSubscriptionCause>(
  "StripeRetrieveSubscriptionCause",
)("StripeRetrieveSubscriptionCause", {
  originalError: Schema.Unknown,
  message: Schema.String,
  method: Schema.String,
}) {}

export class StripeUpdateSubscriptionItemCause extends Schema.TaggedError<StripeUpdateSubscriptionItemCause>(
  "StripeUpdateSubscriptionItemCause",
)("StripeUpdateSubscriptionItemCause", {
  originalError: Schema.Unknown,
  message: Schema.String,
  method: Schema.String,
}) {}

export const StripeErrorCause = Schema.Union(
  StripeCreateClientCause,
  StripeRetrieveSubscriptionCause,
  StripeUpdateSubscriptionItemCause,
);

export class StripeError extends Schema.TaggedError<StripeError>("StripeError")("StripeError", {
  cause: StripeErrorCause,
}) {}
