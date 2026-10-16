import { Schema } from "effect";
import {
  ReintersectCircleIdSchema,
  ReintersectDateSchema,
  ReintersectNonBlankStringSchema,
} from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppHttpsUrlSchema, ReintersectAppReferenceKindSchema } from "./primitives";
import { ReintersectAppExternalIdSchema } from "./rendered";

export const REINTERSECT_APP_SEARCH_TEXT_MAX_LENGTH = 200;
export const REINTERSECT_APP_SEARCH_BODY_MAX_LENGTH = 8000;
export const REINTERSECT_APP_SEARCH_MAX_CIRCLES = 50;

const searchText = ReintersectNonBlankStringSchema.pipe(
  Schema.maxLength(REINTERSECT_APP_SEARCH_TEXT_MAX_LENGTH),
);

export const ReintersectAppSearchCirclesVisibilitySchema = Schema.Struct({
  circleIds: Schema.Array(ReintersectCircleIdSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(REINTERSECT_APP_SEARCH_MAX_CIRCLES),
  ),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppSearchVisibilitySchema = Schema.Union(
  Schema.Literal("workspace"),
  ReintersectAppSearchCirclesVisibilitySchema,
);

export const ReintersectAppUpsertSearchObjectPayloadSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  externalId: ReintersectAppExternalIdSchema,
  title: searchText,
  url: ReintersectAppHttpsUrlSchema,
  subtitle: Schema.optional(searchText),
  body: Schema.optional(
    Schema.String.pipe(Schema.maxLength(REINTERSECT_APP_SEARCH_BODY_MAX_LENGTH)),
  ),
  updatedAt: ReintersectDateSchema,
  visibility: ReintersectAppSearchVisibilitySchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppSearchObjectPathSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  externalId: ReintersectAppExternalIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppSearchObjectSchema = Schema.Struct({
  kind: Schema.String,
  externalId: Schema.String,
  title: Schema.String,
  url: Schema.String,
  subtitle: Schema.NullOr(Schema.String),
  updatedAt: ReintersectDateSchema,
  visibility: Schema.Union(
    Schema.Literal("workspace"),
    Schema.Struct({ circleIds: Schema.Array(Schema.String) }),
  ),
  applied: Schema.Boolean,
});
