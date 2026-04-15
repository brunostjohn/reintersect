import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class GenericError extends Schema.TaggedError<GenericError>("GenericError")(
  "GenericError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  },
  HttpApiSchema.annotations({ status: 500 }),
) {}

export class NotAllowedError extends Schema.TaggedError<NotAllowedError>("NotAllowedError")(
  "NotAllowedError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class NotFoundError extends Schema.TaggedError<NotFoundError>("NotFoundError")(
  "NotFoundError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class BadRequestError extends Schema.TaggedError<BadRequestError>("BadRequestError")(
  "BadRequestError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class RateLimitError extends Schema.TaggedError<RateLimitError>("RateLimitError")(
  "RateLimitError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 429 }),
) {}

export class InvalidTiptapContentError extends Schema.TaggedError<InvalidTiptapContentError>(
  "InvalidTiptapContentError",
)(
  "InvalidTiptapContentError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 400 }),
) {}
