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

export class PosthogGetPromptsCause extends Schema.TaggedError<PosthogGetPromptsCause>(
  "PosthogGetPromptsCause",
)("PosthogGetPromptsCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class PosthogCompilePromptsCause extends Schema.TaggedError<PosthogCompilePromptsCause>(
  "PosthogCompilePromptsCause",
)("PosthogCompilePromptsCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class PosthogFlushCause extends Schema.TaggedError<PosthogFlushCause>("PosthogFlushCause")(
  "PosthogFlushCause",
  {
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class PosthogEvaluateFlagsCause extends Schema.TaggedError<PosthogEvaluateFlagsCause>(
  "PosthogEvaluateFlagsCause",
)("PosthogEvaluateFlagsCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export type PosthogCause =
  | PosthogCaptureCause
  | PosthogIdentifyCause
  | PosthogGroupIdentifyCause
  | PosthogGetPromptsCause
  | PosthogCompilePromptsCause
  | PosthogFlushCause
  | PosthogEvaluateFlagsCause;
export const PosthogCause = Schema.Union(
  PosthogCaptureCause,
  PosthogIdentifyCause,
  PosthogGroupIdentifyCause,
  PosthogGetPromptsCause,
  PosthogCompilePromptsCause,
  PosthogFlushCause,
  PosthogEvaluateFlagsCause,
);

export class PosthogError extends Schema.TaggedError<PosthogError>("PosthogError")(
  "PosthogError",
  {
    cause: PosthogCause,
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}
