import { Schema } from "effect";
import { HttpApiSchema } from "@effect/platform";

export class UnpaidError extends Schema.TaggedError<UnpaidError>("UnpaidError")(
  "UnpaidError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 402 }),
) {}
