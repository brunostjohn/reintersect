import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { ModelProviderSchema } from "#schema/modelProvider";

export class ModelCredentialsMissingError extends Schema.TaggedError<ModelCredentialsMissingError>()(
  "ModelCredentialsMissingError",
  {
    provider: ModelProviderSchema,
  },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class ModelNotAvailableError extends Schema.TaggedError<ModelNotAvailableError>()(
  "ModelNotAvailableError",
  {
    provider: ModelProviderSchema,
    modelId: Schema.String,
  },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ReasoningEffortUnsupportedError extends Schema.TaggedError<ReasoningEffortUnsupportedError>()(
  "ReasoningEffortUnsupportedError",
  {
    provider: ModelProviderSchema,
    modelId: Schema.String,
    supported: Schema.Array(Schema.String),
  },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export const ModelSelectionError = Schema.Union(
  ModelCredentialsMissingError,
  ModelNotAvailableError,
  ReasoningEffortUnsupportedError,
);

export type ModelSelectionError = Schema.Schema.Type<typeof ModelSelectionError>;
