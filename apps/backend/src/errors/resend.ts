import { Schema } from "effect";

export class SendEmailError extends Schema.TaggedError<SendEmailError>("SendEmailError")(
  "SendEmailError",
  {
    message: Schema.String,
  },
) {}

export class ResendError extends Schema.TaggedError<ResendError>("ResendError")("ResendError", {
  cause: Schema.Option(Schema.Union(SendEmailError)),
  originalError: Schema.optional(Schema.Any),
}) {}
