import { Schema } from "effect";

export class ModelGenericCause extends Schema.TaggedError<ModelGenericCause>()(
  "ModelGenericCause",
  {
    message: Schema.String,
  },
) {}

export class ModelStateMismatchCause extends Schema.TaggedError<ModelStateMismatchCause>()(
  "ModelStateMismatchCause",
  {
    message: Schema.String,
  },
) {}

export class ModelMissingCodeCause extends Schema.TaggedError<ModelMissingCodeCause>()(
  "ModelMissingCodeCause",
  {
    message: Schema.String,
  },
) {}

export class ModelOpenAISetupFailedCause extends Schema.TaggedError<ModelOpenAISetupFailedCause>()(
  "ModelOpenAISetupFailedCause",
  {
    error: Schema.optional(Schema.String),
    errorDescription: Schema.optional(Schema.String),
  },
) {}

export const ModelErrorCause = Schema.Union(
  ModelGenericCause,
  ModelStateMismatchCause,
  ModelMissingCodeCause,
  ModelOpenAISetupFailedCause,
);
export type ModelErrorCause = Schema.Schema.Type<typeof ModelErrorCause>;

export class ModelError extends Schema.TaggedError<ModelError>()("ModelError", {
  message: Schema.String,
  cause: ModelErrorCause,
}) {}
