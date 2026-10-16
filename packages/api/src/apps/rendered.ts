import { Schema } from "effect";
import { ReintersectDateSchema, ReintersectNonBlankStringSchema } from "#schemas/primitives";
import {
  ReintersectAppActionCallSchema,
  ReintersectAppActionRefSchema,
  ReintersectAppBlockTreeSchema,
  ReintersectAppHttpsUrlSchema,
  ReintersectAppIconNameSchema,
  ReintersectAppStatusSchema,
  ReintersectAppSummarySchema,
  ReintersectAppToneSchema,
} from "./primitives";

export const REINTERSECT_APP_MAX_ACTION_REFS = 250;

export const ReintersectAppExternalIdSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(200),
);

export const ReintersectAppActionTableSchema = Schema.Record({
  key: ReintersectAppActionRefSchema,
  value: ReintersectAppActionCallSchema,
}).pipe(
  Schema.filter((table) => Object.keys(table).length <= REINTERSECT_APP_MAX_ACTION_REFS, {
    message: () => `Expected at most ${REINTERSECT_APP_MAX_ACTION_REFS} action refs`,
  }),
);

export const ReintersectAppRenderedBlockSchema = Schema.Struct({
  tree: ReintersectAppBlockTreeSchema,
  actions: ReintersectAppActionTableSchema,
});

export const ReintersectAppNoticeSchema = Schema.Struct({
  tone: ReintersectAppToneSchema,
  text: ReintersectNonBlankStringSchema.pipe(Schema.maxLength(140)),
});

const referenceText = ReintersectNonBlankStringSchema.pipe(Schema.maxLength(200));

const referenceCoreFields = {
  title: referenceText,
  subtitle: Schema.optional(referenceText),
  icon: Schema.optional(ReintersectAppIconNameSchema),
  status: Schema.optional(ReintersectAppStatusSchema),
  updatedAt: Schema.optional(ReintersectDateSchema),
  summary: ReintersectAppSummarySchema,
} as const;

export const ReintersectAppReferenceVisibilitySchema = Schema.Literal("public", "restricted");

export const ReintersectAppGrantedResolutionSchema = Schema.Struct({
  url: ReintersectAppHttpsUrlSchema,
  access: Schema.Literal("granted"),
  visibility: ReintersectAppReferenceVisibilitySchema,
  externalId: ReintersectAppExternalIdSchema,
  ...referenceCoreFields,
  block: Schema.optional(ReintersectAppRenderedBlockSchema),
});

export const ReintersectAppWithheldResolutionSchema = Schema.Struct({
  url: ReintersectAppHttpsUrlSchema,
  access: Schema.Literal("unauthorized", "forbidden", "notFound"),
});

export const ReintersectAppUnavailableResolutionSchema = Schema.Struct({
  url: ReintersectAppHttpsUrlSchema,
  access: Schema.Literal("unavailable"),
});

export const ReintersectAppReferenceResolutionSchema = Schema.Union(
  ReintersectAppGrantedResolutionSchema,
  ReintersectAppWithheldResolutionSchema,
  ReintersectAppUnavailableResolutionSchema,
);

export const ReintersectAppReferenceFieldsSchema = Schema.Struct({
  url: Schema.optional(ReintersectAppHttpsUrlSchema),
  visibility: Schema.optional(ReintersectAppReferenceVisibilitySchema),
  title: Schema.optional(referenceText),
  subtitle: Schema.optional(Schema.NullOr(referenceText)),
  icon: Schema.optional(Schema.NullOr(ReintersectAppIconNameSchema)),
  status: Schema.optional(Schema.NullOr(ReintersectAppStatusSchema)),
  updatedAt: Schema.optional(Schema.NullOr(ReintersectDateSchema)),
  summary: Schema.optional(ReintersectAppSummarySchema),
  block: Schema.optional(Schema.NullOr(ReintersectAppRenderedBlockSchema)),
});
