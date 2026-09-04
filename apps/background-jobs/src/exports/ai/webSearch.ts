import { Schema } from "effect";

const UrlSource = Schema.Struct({
  url: Schema.String,
  title: Schema.optional(Schema.String),
  publishedDate: Schema.optional(Schema.String),
});

const LinkSource = Schema.Struct({
  url: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("link")),
  title: Schema.optional(Schema.String),
  publishedDate: Schema.optional(Schema.String).pipe(Schema.fromKey("published_at")),
});

const sourceList = <Source extends Schema.Schema.AnyNoContext>(source: Source, key: string) =>
  Schema.Struct({
    data: Schema.Struct({
      sources: Schema.Array(source).pipe(Schema.propertySignature, Schema.fromKey(key)),
    }),
  });

export const WebSearchResponseSchema = Schema.Union(
  sourceList(UrlSource, "citations"),
  sourceList(UrlSource, "results"),
  sourceList(LinkSource, "news_results"),
  sourceList(LinkSource, "images_results"),
);

export const WebSearchArgumentsSchema = Schema.Struct({ query: Schema.String });
