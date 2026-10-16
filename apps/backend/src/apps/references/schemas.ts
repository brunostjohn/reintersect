import {
  REINTERSECT_APP_URL_MAX_LENGTH,
  ReintersectAppReferenceKindSchema,
  ReintersectAppReferenceSearchItemSchema,
} from "@reintersect/api/apps";
import { IntegrationReferenceDetails } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const INTEGRATION_REFERENCE_URLS_MAX = 20;

export const INTEGRATION_REFERENCE_SEARCH_LIMIT = 20;

const ReferenceUrlSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(REINTERSECT_APP_URL_MAX_LENGTH),
);

export const PreviewIntegrationReferencesPayload = Schema.Struct({
  urls: Schema.Array(ReferenceUrlSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(INTEGRATION_REFERENCE_URLS_MAX),
  ),
  circleId: Schema.optional(Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128))),
});

export const IntegrationReferenceResolveSourceSchema = Schema.Literal("paste", "search");

export type IntegrationReferenceResolveSource = typeof IntegrationReferenceResolveSourceSchema.Type;

export const ResolveIntegrationReferencesPayload = Schema.Struct({
  ...PreviewIntegrationReferencesPayload.fields,
  source: IntegrationReferenceResolveSourceSchema,
});

export const IntegrationReferenceUrlResultSchema = Schema.Union(
  Schema.TaggedStruct("Resolved", { url: Schema.String, details: IntegrationReferenceDetails }),
  Schema.TaggedStruct("Withheld", {
    url: Schema.String,
    appId: Schema.String,
    kind: Schema.String,
    access: Schema.Literal("unauthorized", "forbidden", "notFound"),
  }),
  Schema.TaggedStruct("Failed", { url: Schema.String, appId: Schema.String, kind: Schema.String }),
  Schema.TaggedStruct("Unmatched", { url: Schema.String }),
);

export type IntegrationReferenceUrlResult = typeof IntegrationReferenceUrlResultSchema.Type;

export const SearchIntegrationReferencesPayload = Schema.Struct({
  appId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  kind: ReintersectAppReferenceKindSchema,
  query: Schema.String.pipe(Schema.maxLength(200)),
  limit: Schema.optional(Schema.Int.pipe(Schema.between(1, 50))),
});

export const SearchIntegrationReferencesSuccess = Schema.Struct({
  items: Schema.Array(ReintersectAppReferenceSearchItemSchema),
});
