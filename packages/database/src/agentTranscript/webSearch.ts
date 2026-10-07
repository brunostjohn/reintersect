import type { StoredWebSearchSource, TranscriptWebSearchSource } from "#agentTranscript/types";
import { Array, Option, pipe, Schema } from "effect";

const WEB_SEARCH_SLUG_PREFIX = "COMPOSIO_SEARCH_";

const TOOL_SEARCH_SLUG = "COMPOSIO_SEARCH_TOOLS";

const LINK_URL_MAX_LENGTH = 2048;

const LINK_URL_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);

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

const WebSearchResponse = Schema.Union(
  sourceList(UrlSource, "citations"),
  sourceList(UrlSource, "results"),
  sourceList(LinkSource, "news_results"),
  sourceList(LinkSource, "images_results"),
);

const hostnameOf = (url: string) =>
  Option.liftPredicate(url, (value: string) => value.length <= LINK_URL_MAX_LENGTH).pipe(
    Option.flatMap(Option.liftThrowable((value: string) => new URL(value))),
    Option.filter(
      (parsed) =>
        LINK_URL_PROTOCOLS.has(parsed.protocol) && parsed.username === "" && parsed.password === "",
    ),
    Option.map(({ hostname }) => hostname),
  );

export const isWebSearchSlug = (toolSlug: string) =>
  toolSlug.startsWith(WEB_SEARCH_SLUG_PREFIX) && toolSlug !== TOOL_SEARCH_SLUG;

export const webSearchResponseSources = (response: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(WebSearchResponse)(response),
    ({ data }): ReadonlyArray<StoredWebSearchSource> => data.sources,
  );

export const webSearchSourcesOf = (response: unknown) =>
  pipe(
    Schema.decodeUnknownOption(WebSearchResponse)(response),
    Option.map(({ data }) =>
      Array.filterMap(data.sources, (source) =>
        Option.map(hostnameOf(source.url), (hostname) => ({ hostname, ...source })),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<TranscriptWebSearchSource> => []),
  );
