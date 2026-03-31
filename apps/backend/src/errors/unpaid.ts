import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class UnpaidError extends Schema.TaggedError<UnpaidError>("UnpaidError")(
  "UnpaidError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 402 }),
) {}
