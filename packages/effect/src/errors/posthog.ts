import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class PosthogCaptureCause extends Schema.TaggedError<PosthogCaptureCause>(
  "PosthogCaptureCause",
)("PosthogCaptureCause", {
  originalError: Schema.Option(Schema.Any),
  message: Schema.String,
}) {}

export type PosthogCause = PosthogCaptureCause;
export const PosthogCause = Schema.Union(PosthogCaptureCause);

export class PosthogError extends Schema.TaggedError<PosthogError>("PosthogError")(
  "PosthogError",
  {
    cause: PosthogCause,
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}
