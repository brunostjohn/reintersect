import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class PosthogCaptureCause extends Schema.TaggedError<PosthogCaptureCause>(
  "PosthogCaptureCause",
)("PosthogCaptureCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class PosthogIdentifyCause extends Schema.TaggedError<PosthogIdentifyCause>(
  "PosthogIdentifyCause",
)("PosthogIdentifyCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class PosthogGroupIdentifyCause extends Schema.TaggedError<PosthogGroupIdentifyCause>(
  "PosthogGroupIdentifyCause",
)("PosthogGroupIdentifyCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export type PosthogCause = PosthogCaptureCause | PosthogIdentifyCause | PosthogGroupIdentifyCause;
export const PosthogCause = Schema.Union(
  PosthogCaptureCause,
  PosthogIdentifyCause,
  PosthogGroupIdentifyCause,
);

export class PosthogError extends Schema.TaggedError<PosthogError>("PosthogError")(
  "PosthogError",
  {
    cause: PosthogCause,
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}
