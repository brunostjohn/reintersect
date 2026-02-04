import { Schema } from "effect";
import { HttpApiSchema } from "@effect/platform";

export class GenericError extends Schema.TaggedError<GenericError>("GenericError")(
  "GenericError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 500 }),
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
  },
  HttpApiSchema.annotations({ status: 400 }),
) {}
