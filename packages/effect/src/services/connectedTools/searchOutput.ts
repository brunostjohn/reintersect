import type {
  ConnectorSearchResult,
  ConnectorToolSchemaEntry,
  SearchConnectorToolsOutput,
} from "@reintersect/database/agentTranscript";
import type { ConnectorToolHit } from "./catalogIndex";
import type { HealthByToolkit, RunnableScope } from "./catalogTypes";
import type { ConnectorSearchTuning } from "./searchQuery";
import type { RankedSearch } from "./searchRank";
import { Array, HashSet, pipe, Record } from "effect";
import { publicToolkitSlug } from "#schema/integrations";
import { untrustedContent } from "#utils/untrustedContent";
import { compactDescription, firstSentence, parseInputSchema } from "./catalogDocuments";
import { compactInputSchema } from "./searchCompact";
import { connectSuggestions, toolkitStatuses } from "./searchStatus";

const INLINE_DESCRIPTION_MAX_CHARS = 240;

const ONE_LINE_DESCRIPTION_MAX_CHARS = 100;

export const toolkitLabel = (hit: Pick<ConnectorToolHit, "source" | "toolkit">) =>
  hit.source === "composio" ? publicToolkitSlug(hit.toolkit) : hit.toolkit;

const descriptionOf = (hit: ConnectorToolHit, inline: boolean) => {
  const text = inline
    ? compactDescription(hit.description, INLINE_DESCRIPTION_MAX_CHARS)
    : firstSentence(hit.description, ONE_LINE_DESCRIPTION_MAX_CHARS);

  return hit.source === "mcp" ? untrustedContent({ source: hit.toolkitName, text }) : text;
};

export const toolSchemaEntry = (
  hit: ConnectorToolHit,
  inline: boolean,
): ConnectorToolSchemaEntry => ({
  tool_slug: hit.slug,
  toolkit: toolkitLabel(hit),
  source: hit.source,
  description: descriptionOf(hit, inline),
  ...(inline ? { input_schema: compactInputSchema(parseInputSchema(hit.inputSchemaJson)) } : {}),
});

const resultOf = ({
  index,
  useCase,
  primary,
  related,
}: RankedSearch["queries"][number]): ConnectorSearchResult => ({
  index,
  use_case: useCase,
  primary_tool_slugs: Array.map(primary, (hit) => hit.slug),
  related_tool_slugs: Array.map(related, (hit) => hit.slug),
  toolkits: pipe([...primary, ...related], Array.map(toolkitLabel), Array.dedupe),
});

const toolSchemasOf = (ranked: RankedSearch, tuning: ConnectorSearchTuning) => {
  const hits = Array.flatMap(ranked.queries, ({ primary, related }) => [...primary, ...related]);
  const inlineSlugs = HashSet.fromIterable(
    Array.flatMap(ranked.queries, ({ primary }) =>
      Array.map(Array.take(primary, tuning.inlineSchemas), (hit) => hit.slug),
    ),
  );

  return pipe(
    Array.dedupeWith(hits, (left, right) => left.slug === right.slug),
    Array.map(
      (hit) => [hit.slug, toolSchemaEntry(hit, HashSet.has(inlineSlugs, hit.slug))] as const,
    ),
    Record.fromEntries,
  );
};

export interface ShapeSearchOutputOptions {
  readonly ranked: RankedSearch;
  readonly scope: RunnableScope;
  readonly health: HealthByToolkit;
  readonly tuning: ConnectorSearchTuning;
}

export const resultToolkits = (ranked: RankedSearch) =>
  pipe(
    ranked.queries,
    Array.flatMap(({ primary, related }) => [...primary, ...related]),
    Array.filter((hit) => hit.source === "composio"),
    Array.map((hit) => hit.toolkit),
    Array.dedupe,
  );

export const shapeSearchOutput = ({
  ranked,
  scope,
  health,
  tuning,
}: ShapeSearchOutputOptions): SearchConnectorToolsOutput => ({
  successful: true,
  error: null,
  data: {
    results: Array.map(ranked.queries, resultOf),
    tool_schemas: toolSchemasOf(ranked, tuning),
    toolkit_connection_statuses: toolkitStatuses({
      hits: Array.flatMap(ranked.queries, ({ primary, related }) => [...primary, ...related]),
      scope,
      health,
    }),
    connect_suggestions: connectSuggestions(ranked.suggestions),
  },
});
