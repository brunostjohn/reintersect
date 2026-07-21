import { ReintersectCircleSlugSchema } from "@api/schemas/primitives";
import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "./common";

/** The submitted document is empty, malformed, or unsupported. */
export class ReintersectApiInvalidDocumentError extends Schema.TaggedError<ReintersectApiInvalidDocumentError>(
  "ReintersectApiInvalidDocumentError",
)(
  "ReintersectApiInvalidDocumentError",
  {
    ...commonErrorFields,
    reason: Schema.Literal("empty", "invalid-structure", "invalid-attributes", "unsupported"),
  },
  HttpApiSchema.annotations({ status: 422 }),
) {}

/** A referenced person, circle, or conversation is unavailable. */
export class ReintersectApiMentionUnavailableError extends Schema.TaggedError<ReintersectApiMentionUnavailableError>(
  "ReintersectApiMentionUnavailableError",
)(
  "ReintersectApiMentionUnavailableError",
  {
    ...commonErrorFields,
    mentionId: Schema.String,
    mentionType: Schema.Literal("person", "circle", "conversation"),
  },
  HttpApiSchema.annotations({ status: 422 }),
) {}

/** A circle referenced by slug is missing or unavailable to the caller. */
export class ReintersectApiCircleMentionUnavailableError extends Schema.TaggedError<ReintersectApiCircleMentionUnavailableError>(
  "ReintersectApiCircleMentionUnavailableError",
)(
  "ReintersectApiCircleMentionUnavailableError",
  {
    ...commonErrorFields,
    slug: ReintersectCircleSlugSchema,
  },
  HttpApiSchema.annotations({ status: 422 }),
) {}

/** The document contains an unsupported emoji name. */
export class ReintersectApiInvalidEmojiNameError extends Schema.TaggedError<ReintersectApiInvalidEmojiNameError>(
  "ReintersectApiInvalidEmojiNameError",
)(
  "ReintersectApiInvalidEmojiNameError",
  { ...commonErrorFields, name: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}

/** The document contains a link with an unsafe URL protocol. */
export class ReintersectApiUnsafeLinkError extends Schema.TaggedError<ReintersectApiUnsafeLinkError>(
  "ReintersectApiUnsafeLinkError",
)(
  "ReintersectApiUnsafeLinkError",
  { ...commonErrorFields, href: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}

/** An asset reference is missing, not ready, or attached elsewhere. */
export class ReintersectApiInvalidAssetReferenceError extends Schema.TaggedError<ReintersectApiInvalidAssetReferenceError>(
  "ReintersectApiInvalidAssetReferenceError",
)(
  "ReintersectApiInvalidAssetReferenceError",
  {
    ...commonErrorFields,
    assetId: Schema.String,
    reason: Schema.Literal("missing", "not-ready", "conflict"),
  },
  HttpApiSchema.annotations({ status: 422 }),
) {}
