import { Schema } from "effect";
import { HttpApiSchema } from "@effect/platform";

export class HashError extends Schema.TaggedError<HashError>("HashError")(
  "HashError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 500 }),
) {}
