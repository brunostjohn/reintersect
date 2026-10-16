import { Schema } from "effect";
import { AppJsonSchemaIssueSchema } from "#services/apps/jsonSchema";

export class IntegrationBlockNotFoundError extends Schema.TaggedError<IntegrationBlockNotFoundError>()(
  "IntegrationBlockNotFoundError",
  { blockId: Schema.String },
) {}

export class IntegrationBlockForbiddenError extends Schema.TaggedError<IntegrationBlockForbiddenError>()(
  "IntegrationBlockForbiddenError",
  { blockId: Schema.String, reason: Schema.Literal("access", "audience") },
) {}

export const IntegrationBlockUnavailableReason = Schema.Literal(
  "removed",
  "pending",
  "installInactive",
  "dataMissing",
);

export class IntegrationBlockUnavailableError extends Schema.TaggedError<IntegrationBlockUnavailableError>()(
  "IntegrationBlockUnavailableError",
  { blockId: Schema.String, reason: IntegrationBlockUnavailableReason },
) {}

export class IntegrationBlockFinalError extends Schema.TaggedError<IntegrationBlockFinalError>()(
  "IntegrationBlockFinalError",
  { blockId: Schema.String },
) {}

export class IntegrationBlockStaleError extends Schema.TaggedError<IntegrationBlockStaleError>()(
  "IntegrationBlockStaleError",
  { blockId: Schema.String, revision: Schema.Int },
) {}

export class IntegrationBlockVersionConflictError extends Schema.TaggedError<IntegrationBlockVersionConflictError>()(
  "IntegrationBlockVersionConflictError",
  { blockId: Schema.String, expectedRevision: Schema.Int, currentRevision: Schema.Int },
) {}

export class IntegrationBlockInstallNotFoundError extends Schema.TaggedError<IntegrationBlockInstallNotFoundError>()(
  "IntegrationBlockInstallNotFoundError",
  { installId: Schema.String },
) {}

export class IntegrationBlockTypeUnknownError extends Schema.TaggedError<IntegrationBlockTypeUnknownError>()(
  "IntegrationBlockTypeUnknownError",
  { appId: Schema.String, blockType: Schema.String },
) {}

export const IntegrationBlockRenderInvalidReason = Schema.Literal(
  "malformed",
  "unknownNode",
  "unknownMark",
  "invalidAttrs",
  "invalidContent",
  "limitExceeded",
  "missingAction",
  "unknownAction",
  "actionArgsTooLarge",
  "actionArgsInvalid",
);
export type IntegrationBlockRenderInvalidReason = typeof IntegrationBlockRenderInvalidReason.Type;

export class IntegrationBlockRenderInvalidError extends Schema.TaggedError<IntegrationBlockRenderInvalidError>()(
  "IntegrationBlockRenderInvalidError",
  {
    reason: IntegrationBlockRenderInvalidReason,
    path: Schema.Array(Schema.Union(Schema.String, Schema.Number)),
    message: Schema.String,
  },
) {}

const invalidValueFields = {
  reason: Schema.Literal("tooLarge", "invalid"),
  issues: Schema.Array(AppJsonSchemaIssueSchema),
};

export class IntegrationBlockStateInvalidError extends Schema.TaggedError<IntegrationBlockStateInvalidError>()(
  "IntegrationBlockStateInvalidError",
  invalidValueFields,
) {}

export class IntegrationBlockPropsInvalidError extends Schema.TaggedError<IntegrationBlockPropsInvalidError>()(
  "IntegrationBlockPropsInvalidError",
  invalidValueFields,
) {}

export class IntegrationBlockInputInvalidError extends Schema.TaggedError<IntegrationBlockInputInvalidError>()(
  "IntegrationBlockInputInvalidError",
  invalidValueFields,
) {}

export class IntegrationBlockTargetNotFoundError extends Schema.TaggedError<IntegrationBlockTargetNotFoundError>()(
  "IntegrationBlockTargetNotFoundError",
  { target: Schema.Literal("circle", "conversation", "member") },
) {}
