import type { WebSearchSource } from "@reintersect/background-jobs/ai";
import type { ToolMetadataEntry } from "$lib/components/agents/parts/activity";
import type { PartByType } from "$lib/components/agents/parts/types";
import {
  WebSearchArgumentsSchema,
  webSearchCallSources,
  webSearchSourcesOf,
} from "@reintersect/background-jobs/ai";
import { Array, Option, pipe, Schema } from "effect";
import { hostnameOf } from "$lib/favicon";
import { presentToolProvider } from "./multiExecuteActivity";

export type { WebSearchSource } from "@reintersect/background-jobs/ai";
export { WEB_SEARCH_SOURCE_LIMIT } from "@reintersect/background-jobs/ai";

export interface WebSearchCall {
  index: number;
  toolSlug: string;
  query?: string;
  sources: ReadonlyArray<WebSearchSource>;
}

type MultiExecutePart = PartByType<"tool-ExecuteConnectorTools">;

const decodeArguments = Schema.decodeUnknownOption(WebSearchArgumentsSchema);

const webSearchSlugs = (entries: ToolMetadataEntry[]) =>
  new Set(
    Array.filterMap(entries, ({ toolSlug, metadata }) =>
      metadata !== undefined && presentToolProvider(metadata).kind === "webSearch"
        ? Option.some(toolSlug)
        : Option.none(),
    ),
  );

const byUrl = (left: WebSearchSource, right: WebSearchSource) => left.url === right.url;

export const getWebSearchCalls = (
  part: MultiExecutePart,
  entries: ToolMetadataEntry[],
): WebSearchCall[] => {
  if (part.state === "input-streaming") return [];

  const slugs = webSearchSlugs(entries);
  const answered = webSearchCallSources(part);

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
      sources: Option.match(
        Array.findFirst(answered, (call) => call.index === index),
        {
          onNone: (): ReadonlyArray<WebSearchSource> => [],
          onSome: ({ sources }) => sources,
        },
      ),
    })),
  );
};

export const getWebSearchCitations = (part: MultiExecutePart): ReadonlyArray<WebSearchSource> => {
  if (part.state !== "output-available") return [];

  return pipe(
    part.output.data?.results ?? [],
    Array.flatMap((result) => webSearchSourcesOf(result.response)),
    Array.dedupeWith(byUrl),
  );
};
