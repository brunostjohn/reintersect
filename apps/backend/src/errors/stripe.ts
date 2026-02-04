import { Schema } from "effect";

export class StripeError extends Schema.TaggedError<StripeError>("StripeError")("StripeError", {
  originalError: Schema.Unknown,
  message: Schema.String,
  method: Schema.String,
}) {}
