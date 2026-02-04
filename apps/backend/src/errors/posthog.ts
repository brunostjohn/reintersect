import { Schema } from "effect";
import { HttpApiSchema } from "@effect/platform";

export class PosthogError extends Schema.TaggedError<PosthogError>("PosthogError")(
  "PosthogError",
  {
    message: Schema.String,
    originalError: Schema.Option(Schema.Any),
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}
