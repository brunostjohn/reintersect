import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class DbError extends Schema.TaggedError<DbError>("DbError")(
  "DbError",
  {
    message: Schema.String,
    originalError: Schema.optional(Schema.Unknown),
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}
