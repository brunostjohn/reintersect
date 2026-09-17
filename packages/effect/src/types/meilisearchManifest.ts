import { Schema } from "effect";

export const MeiliIndexNameSchema = Schema.Literal(
  "members",
  "circles",
  "posts",
  "comments",
  "decisions",
  "entities",
  "memories",
);

const StringArraySchema = Schema.mutable(Schema.Array(Schema.String));

const MeilisearchIndexSettingsSchema = Schema.Struct({
  displayedAttributes: StringArraySchema,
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
  searchableAttributes: StringArraySchema,
  sortableAttributes: StringArraySchema,
  stopWords: Schema.optional(StringArraySchema),
});

const OpenAiEmbedderSettingsSchema = Schema.Struct({
  documentTemplate: Schema.String,
  documentTemplateMaxBytes: Schema.Number,
  model: Schema.Literal("text-embedding-3-small", "text-embedding-3-large"),
  source: Schema.Literal("openAi"),
});

const makeMeilisearchIndexDefinitionSchema = <
  const Name extends Schema.Schema.Type<typeof MeiliIndexNameSchema>,
  const EmbedderName extends `${Name}-openai`,
>(
  name: Name,
  embedderName: EmbedderName,
) =>
  Schema.Struct({
    embedder: Schema.Struct({
      name: Schema.Literal(embedderName),
      settings: OpenAiEmbedderSettingsSchema,
    }),
    name: Schema.Literal(name),
    settings: MeilisearchIndexSettingsSchema,
  });

export const MeilisearchIndexDefinitionsSchema = Schema.mutable(
  Schema.Tuple(
    makeMeilisearchIndexDefinitionSchema("members", "members-openai"),
    makeMeilisearchIndexDefinitionSchema("circles", "circles-openai"),
    makeMeilisearchIndexDefinitionSchema("posts", "posts-openai"),
    makeMeilisearchIndexDefinitionSchema("comments", "comments-openai"),
    makeMeilisearchIndexDefinitionSchema("decisions", "decisions-openai"),
    makeMeilisearchIndexDefinitionSchema("entities", "entities-openai"),
    makeMeilisearchIndexDefinitionSchema("memories", "memories-openai"),
  ),
);
