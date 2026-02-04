import { Schema } from "effect";
import { HttpApiSchema } from "@effect/platform";

export class DbError extends Schema.TaggedError<DbError>("DbError")(
  "DbError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}
