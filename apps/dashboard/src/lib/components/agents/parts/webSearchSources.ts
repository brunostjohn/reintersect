import type { ToolMetadataEntry } from "$lib/components/agents/parts/activity";
import type { PartByType } from "$lib/components/agents/parts/types";
import { WebSearchArgumentsSchema, WebSearchResponseSchema } from "@reintersect/background-jobs/ai";
import { Array, Option, pipe, Schema } from "effect";
import { presentToolProvider } from "./multiExecuteActivity";

export const WEB_SEARCH_SOURCE_LIMIT = 3;

export interface WebSearchSource {
  hostname: string;
  url: string;
  title?: string;
  publishedDate?: string;
}

export interface WebSearchCall {
  index: number;
  toolSlug: string;
  query?: string;
  sources: WebSearchSource[];
}

type MultiExecutePart = PartByType<"tool-COMPOSIO_MULTI_EXECUTE_TOOL">;

const decodeResponse = Schema.decodeUnknownOption(WebSearchResponseSchema);
const decodeArguments = Schema.decodeUnknownOption(WebSearchArgumentsSchema);
const hostnameOf = Option.liftThrowable((url: string) => new URL(url).hostname);

const webSearchSlugs = (entries: ToolMetadataEntry[]) =>
  new Set(
    Array.filterMap(entries, ({ toolSlug, metadata }) =>
      metadata !== undefined && presentToolProvider(metadata).kind === "webSearch"
        ? Option.some(toolSlug)
        : Option.none(),
    ),
  );

const sourcesOfResult = (response: unknown): WebSearchSource[] =>
  pipe(
    decodeResponse(response),
    Option.map(({ data }) =>
      Array.filterMap(data.sources, ({ url, title, publishedDate }) =>
        Option.map(
          hostnameOf(url),
          (hostname): WebSearchSource => ({ hostname, url, title, publishedDate }),
        ),
      ),
    ),
    Option.getOrElse((): WebSearchSource[] => []),
  );

const byHostname = (left: WebSearchSource, right: WebSearchSource) =>
  left.hostname === right.hostname;

const byUrl = (left: WebSearchSource, right: WebSearchSource) => left.url === right.url;

export const getWebSearchCalls = (
  part: MultiExecutePart,
  entries: ToolMetadataEntry[],
): WebSearchCall[] => {
  if (part.state === "input-streaming") return [];

  const slugs = webSearchSlugs(entries);
  const results = part.state === "output-available" ? (part.output.data?.results ?? []) : [];

  return pipe(
    part.input?.tools ?? [],
    Array.map((tool, index) => ({ tool, index })),
    Array.filter(({ tool }) => slugs.has(tool?.tool_slug ?? "")),
    Array.map(({ tool, index }) => ({
      index,
      toolSlug: tool?.tool_slug ?? "",
      query: Option.getOrUndefined(
        Option.map(decodeArguments(tool?.arguments), ({ query }) => query),
      ),
      sources: Array.dedupeWith(
        sourcesOfResult(results.find((result) => result.index === index)?.response),
        byHostname,
      ),
    })),
  );
};

export const getWebSearchCitations = (part: MultiExecutePart): WebSearchSource[] => {
  if (part.state !== "output-available") return [];

  return pipe(
    part.output.data?.results ?? [],
    Array.flatMap((result) => sourcesOfResult(result.response)),
    Array.dedupeWith(byUrl),
  );
};

export const SOURCE_CHIP_CLASS =
  "bg-muted text-muted-foreground hover:bg-muted/60 hover:text-foreground inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] leading-4 transition-colors";

export const SOURCE_CHIP_FAVICON_CLASS = "size-3.5 shrink-0 rounded-[3px]";

export const faviconUrl = (hostname: string) =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;
