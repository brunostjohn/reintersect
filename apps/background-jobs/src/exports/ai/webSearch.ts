import { normalizeLinkUrl, parseLinkUrl } from "@reintersect/effect/links";
import { Array, Option, pipe, Schema } from "effect";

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

export const WEB_SEARCH_SOURCE_LIMIT = 3;

export const AGENT_CITED_URL_LIMIT = 20;

const WEB_SEARCH_SLUG_PREFIX = "COMPOSIO_SEARCH_";

const TOOL_SEARCH_SLUG = "COMPOSIO_SEARCH_TOOLS";

const CITE_TAG_PATTERN = /<Cite\b[^>]*?\burl\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gu;

export interface WebSearchSource {
  hostname: string;
  url: string;
  title?: string;
  publishedDate?: string;
}

export interface WebSearchCallSources {
  index: number;
  toolSlug: string;
  query?: string;
  sources: ReadonlyArray<WebSearchSource>;
}

export type AgentCitedUrlForm = "cite" | "search_source";

export interface AgentCitedUrl {
  url: string;
  title?: string;
  publishedDate?: string;
  form: AgentCitedUrlForm;
}

const ExecuteConnectorToolsOutputPart = Schema.Struct({
  type: Schema.Literal("tool-ExecuteConnectorTools"),
  state: Schema.Literal("output-available"),
  input: Schema.Struct({
    tools: Schema.Array(
      Schema.Struct({ tool_slug: Schema.String, arguments: Schema.optional(Schema.Unknown) }),
    ),
  }),
  output: Schema.Struct({
    data: Schema.Struct({
      results: Schema.Array(
        Schema.Struct({ index: Schema.Number, response: Schema.optional(Schema.Unknown) }),
      ),
    }),
  }),
});

const TextPart = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const decodeResponse = Schema.decodeUnknownOption(WebSearchResponseSchema);
const decodeArguments = Schema.decodeUnknownOption(WebSearchArgumentsSchema);
const decodeExecutePart = Schema.decodeUnknownOption(ExecuteConnectorToolsOutputPart);
const decodeTextPart = Schema.decodeUnknownOption(TextPart);

const isWebSearchSlug = (toolSlug: string) =>
  toolSlug.startsWith(WEB_SEARCH_SLUG_PREFIX) && toolSlug !== TOOL_SEARCH_SLUG;

const byHostname = (left: WebSearchSource, right: WebSearchSource) =>
  left.hostname === right.hostname;

const sameNormalizedUrl = (left: { url: string }, right: { url: string }) =>
  normalizeLinkUrl(left.url) === normalizeLinkUrl(right.url);

export const webSearchSourcesOf = (response: unknown): ReadonlyArray<WebSearchSource> =>
  pipe(
    decodeResponse(response),
    Option.map(({ data }) =>
      Array.filterMap(data.sources, ({ url, title, publishedDate }) =>
        Option.map(
          parseLinkUrl(url),
          ({ hostname }): WebSearchSource => ({ hostname, url, title, publishedDate }),
        ),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<WebSearchSource> => []),
  );

export const webSearchCallSources = (part: unknown): ReadonlyArray<WebSearchCallSources> =>
  pipe(
    decodeExecutePart(part),
    Option.map(({ input, output }) =>
      Array.filterMap(output.data.results, ({ index, response }) =>
        pipe(
          Array.get(input.tools, index),
          Option.filter(({ tool_slug }) => isWebSearchSlug(tool_slug)),
          Option.flatMap((tool) =>
            Option.map(decodeResponse(response), () => ({
              index,
              toolSlug: tool.tool_slug,
              query: Option.getOrUndefined(
                Option.map(decodeArguments(tool.arguments), ({ query }) => query),
              ),
              sources: Array.dedupeWith(webSearchSourcesOf(response), byHostname),
            })),
          ),
        ),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<WebSearchCallSources> => []),
  );

const citedUrlsOf = (text: string) =>
  Array.filterMap(Array.fromIterable(text.matchAll(CITE_TAG_PATTERN)), ([, double, single]) =>
    Option.fromNullable(double ?? single),
  );

const citeOf = (url: string, sources: ReadonlyArray<WebSearchSource>): AgentCitedUrl =>
  Option.match(
    Array.findFirst(sources, (source) => sameNormalizedUrl(source, { url })),
    {
      onNone: () => ({ url, form: "cite" }),
      onSome: ({ publishedDate, title }) => ({ url, title, publishedDate, form: "cite" }),
    },
  );

export const agentCitedUrls = (parts: ReadonlyArray<unknown>): ReadonlyArray<AgentCitedUrl> => {
  const calls = Array.flatMap(parts, webSearchCallSources);
  const allSources = Array.flatMap(calls, ({ sources }) => sources);
  const cites = pipe(
    Array.filterMap(parts, (part) => decodeTextPart(part)),
    Array.flatMap(({ text }) => citedUrlsOf(text)),
    Array.map((url) => citeOf(url, allSources)),
  );
  const searchSources = Array.flatMap(calls, ({ sources }) =>
    Array.map(
      Array.take(sources, WEB_SEARCH_SOURCE_LIMIT),
      ({ publishedDate, title, url }): AgentCitedUrl => ({
        url,
        title,
        publishedDate,
        form: "search_source",
      }),
    ),
  );

  return pipe(
    Array.appendAll(cites, searchSources),
    Array.dedupeWith(sameNormalizedUrl),
    Array.take(AGENT_CITED_URL_LIMIT),
  );
};
