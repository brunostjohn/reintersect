import { Schema } from "effect";

export const MeiliIndexNameSchema = Schema.Literal(
  "members",
  "circles",
  "posts",
  "comments",
  "decisions",
  "entities",
  "memories",
  "assets",
  "assetParts",
  "agentMessages",
  "agentConversations",
  "links",
  "importedMessages",
  "calls",
  "directMessages",
  "appObjects",
  "connectorTools",
  "stories",
);

const StringArraySchema = Schema.mutable(Schema.Array(Schema.String));

const MeilisearchIndexSettingsSchema = Schema.Struct({
  displayedAttributes: StringArraySchema,
  distinctAttribute: Schema.optional(Schema.String),
  faceting: Schema.optional(Schema.Struct({ maxValuesPerFacet: Schema.Number })),
  filterableAttributes: StringArraySchema,
  foreignKeys: Schema.optional(
    Schema.mutable(
      Schema.Array(
        Schema.mutable(
          Schema.Struct({
            fieldName: Schema.String,
            foreignIndexUid: MeiliIndexNameSchema,
          }),
        ),
      ),
    ),
  ),
  pagination: Schema.optional(Schema.Struct({ maxTotalHits: Schema.Number })),
  searchableAttributes: StringArraySchema,
  sortableAttributes: StringArraySchema,
  stopWords: Schema.optional(StringArraySchema),
});

const VoyageTextRequestSchema = Schema.Struct({
  input: Schema.mutable(Schema.Tuple(Schema.Literal("{{fragment}}"), Schema.Literal("{{..}}"))),
  model: Schema.Literal("voyage-4-large"),
  output_dimension: Schema.Number,
});

const VoyageMultimodalRequestSchema = Schema.Struct({
  inputs: Schema.mutable(Schema.Tuple(Schema.Literal("{{fragment}}"), Schema.Literal("{{..}}"))),
  model: Schema.Literal("voyage-multimodal-3.5"),
  output_dimension: Schema.Number,
});

const VoyageEmbeddingResponseSchema = Schema.Struct({
  data: Schema.mutable(
    Schema.Tuple(
      Schema.Struct({ embedding: Schema.Literal("{{embedding}}") }),
      Schema.Literal("{{..}}"),
    ),
  ),
});

const EmbedderFragmentContentSchema = Schema.Union(
  Schema.Struct({ text: Schema.String, type: Schema.Literal("text") }),
  Schema.Struct({ image_url: Schema.String, type: Schema.Literal("image_url") }),
  Schema.Struct({ image_base64: Schema.String, type: Schema.Literal("image_base64") }),
);

const EmbedderFragmentsSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Struct({
    value: Schema.Union(
      Schema.String,
      Schema.Struct({
        content: Schema.mutable(Schema.Array(EmbedderFragmentContentSchema)),
      }),
    ),
  }),
});

const EmbedderSettingsSchema = Schema.Struct({
  dimensions: Schema.Number,
  indexingFragments: EmbedderFragmentsSchema,
  request: Schema.Union(VoyageTextRequestSchema, VoyageMultimodalRequestSchema),
  response: VoyageEmbeddingResponseSchema,
  searchFragments: EmbedderFragmentsSchema,
  source: Schema.Literal("rest"),
  url: Schema.String,
});

const makeMeilisearchIndexDefinitionSchema = <
  const Name extends Schema.Schema.Type<typeof MeiliIndexNameSchema>,
  const EmbedderName extends `${Name}-${string}`,
>(
  name: Name,
  embedderName: EmbedderName,
) =>
  Schema.Struct({
    embedder: Schema.Struct({
      name: Schema.Literal(embedderName),
      settings: EmbedderSettingsSchema,
    }),
    name: Schema.Literal(name),
    settings: MeilisearchIndexSettingsSchema,
  });

export const MeilisearchIndexDefinitionsSchema = Schema.mutable(
  Schema.Tuple(
    makeMeilisearchIndexDefinitionSchema("members", "members-text"),
    makeMeilisearchIndexDefinitionSchema("circles", "circles-text"),
    makeMeilisearchIndexDefinitionSchema("posts", "posts-text"),
    makeMeilisearchIndexDefinitionSchema("comments", "comments-text"),
    makeMeilisearchIndexDefinitionSchema("decisions", "decisions-text"),
    makeMeilisearchIndexDefinitionSchema("entities", "entities-text"),
    makeMeilisearchIndexDefinitionSchema("memories", "memories-text"),
    makeMeilisearchIndexDefinitionSchema("assets", "assets-multimodal"),
    makeMeilisearchIndexDefinitionSchema("assetParts", "assetParts-text"),
    makeMeilisearchIndexDefinitionSchema("agentMessages", "agentMessages-text"),
    makeMeilisearchIndexDefinitionSchema("agentConversations", "agentConversations-text"),
    makeMeilisearchIndexDefinitionSchema("links", "links-multimodal"),
    makeMeilisearchIndexDefinitionSchema("importedMessages", "importedMessages-text"),
    makeMeilisearchIndexDefinitionSchema("calls", "calls-text"),
    makeMeilisearchIndexDefinitionSchema("directMessages", "directMessages-text"),
    makeMeilisearchIndexDefinitionSchema("appObjects", "appObjects-text"),
    makeMeilisearchIndexDefinitionSchema("connectorTools", "connectorTools-text"),
    makeMeilisearchIndexDefinitionSchema("stories", "stories-text"),
  ),
);
