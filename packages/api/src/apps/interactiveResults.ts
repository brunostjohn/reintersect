import { Schema } from "effect";
import { ReintersectDocumentSchema } from "#schemas/documents";
import { ReintersectMemberIdSchema, ReintersectNonBlankStringSchema } from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import {
  ReintersectAppBlockTreeSchema,
  ReintersectAppBlockTypeSchema,
  ReintersectAppHttpsUrlSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppKeySchema,
  ReintersectAppStatusSchema,
  ReintersectAppSummarySchema,
} from "./primitives";
import {
  ReintersectAppActionTableSchema,
  ReintersectAppNoticeSchema,
  ReintersectAppReferenceResolutionSchema,
  ReintersectAppRenderedBlockSchema,
} from "./rendered";

const shortText = (maxLength: number) =>
  ReintersectNonBlankStringSchema.pipe(Schema.maxLength(maxLength));

export const ReintersectAppBlockRenderResultSchema = ReintersectAppRenderedBlockSchema.annotations(
  reintersectApiStrictAnnotations,
);

export const ReintersectAppNotifySchema = Schema.Struct({
  memberId: ReintersectMemberIdSchema,
  text: shortText(280),
});

export const ReintersectAppBlockActionResultSchema = Schema.Struct({
  state: Schema.optional(ReintersectAppJsonObjectSchema),
  tree: Schema.optional(ReintersectAppBlockTreeSchema),
  actions: Schema.optional(ReintersectAppActionTableSchema),
  notice: Schema.optional(ReintersectAppNoticeSchema),
  fieldErrors: Schema.optional(
    Schema.Record({ key: ReintersectAppKeySchema, value: shortText(200) }),
  ),
  openUrl: Schema.optional(ReintersectAppHttpsUrlSchema),
  final: Schema.optional(Schema.Struct({ summary: Schema.optional(ReintersectAppSummarySchema) })),
  notify: Schema.optional(Schema.Array(ReintersectAppNotifySchema).pipe(Schema.maxItems(20))),
  revalidate: Schema.optional(Schema.Boolean),
})
  .annotations(reintersectApiStrictAnnotations)
  .pipe(
    Schema.filter((result) => (result.tree === undefined) === (result.actions === undefined), {
      message: () => "Return tree and actions together.",
    }),
  );

export const ReintersectAppBlockInsertResultSchema = Schema.Struct({
  state: ReintersectAppJsonObjectSchema,
  tree: ReintersectAppBlockTreeSchema,
  actions: ReintersectAppActionTableSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppSelectOptionSchema = Schema.Struct({
  value: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(200)),
  label: shortText(120),
  description: Schema.optional(shortText(200)),
});

export const ReintersectAppSelectSearchResultSchema = Schema.Struct({
  options: Schema.Array(ReintersectAppSelectOptionSchema).pipe(Schema.maxItems(50)),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppReferenceResolveResultSchema = Schema.Struct({
  items: Schema.Array(ReintersectAppReferenceResolutionSchema).pipe(Schema.maxItems(20)),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppReferenceSearchItemSchema = Schema.Struct({
  url: ReintersectAppHttpsUrlSchema,
  title: shortText(200),
  subtitle: Schema.optional(shortText(200)),
  status: Schema.optional(ReintersectAppStatusSchema),
});

export const ReintersectAppReferenceSearchResultSchema = Schema.Struct({
  items: Schema.Array(ReintersectAppReferenceSearchItemSchema).pipe(Schema.maxItems(50)),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppInvocationVisibilitySchema = Schema.Literal("public", "private");

export const ReintersectAppInvocationAnswerSchema = Schema.Struct({
  visibility: ReintersectAppInvocationVisibilitySchema,
  content: Schema.optional(ReintersectDocumentSchema),
  block: Schema.optional(
    Schema.Struct({ type: ReintersectAppBlockTypeSchema, props: ReintersectAppJsonObjectSchema }),
  ),
  notice: Schema.optional(ReintersectAppNoticeSchema),
  streaming: Schema.optional(Schema.Boolean),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppInvocationDeferralSchema = Schema.Struct({
  visibility: ReintersectAppInvocationVisibilitySchema,
  streaming: Schema.optional(Schema.Boolean),
}).annotations(reintersectApiStrictAnnotations);
