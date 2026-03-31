import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class HashError extends Schema.TaggedError<HashError>("HashError")(
  "HashError",
  {
    message: Schema.String,
  },
  HttpApiSchema.annotations({ status: 500 }),
) {}
