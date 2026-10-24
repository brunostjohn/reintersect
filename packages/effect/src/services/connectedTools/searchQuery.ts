import type { MultiSearchQuery } from "meilisearch";
import type { RunnableScope } from "./catalogTypes";
import { Array, pipe } from "effect";
import { internalToolkitSlug } from "#schema/integrations";
import { isReadOnlyTool, KNOWN_READ_ONLY_TOOL_SLUGS } from "#services/connectedTools/execute/refs";
import { EMBEDDER_NAME_BY_INDEX } from "#types/index";
import { composioDocumentId } from "./catalogDocuments";
import { inList, quoted } from "./catalogIndex";

export interface ConnectorSearchTuning {
  readonly semanticRatio: number;
  readonly candidateLimit: number;
  readonly primaryLimit: number;
  readonly relatedLimit: number;
  readonly inlineSchemas: number;
  readonly suggestionLimit: number;
}

export const DEFAULT_SEARCH_TUNING: ConnectorSearchTuning = {
  semanticRatio: 0.9,
  candidateLimit: 24,
  primaryLimit: 5,
  relatedLimit: 4,
  inlineSchemas: 2,
  suggestionLimit: 3,
};

export const scopedToolkits = (toolkits: ReadonlyArray<string>) =>
  pipe(
    toolkits,
    Array.map((toolkit) => internalToolkitSlug(toolkit.trim()).toLowerCase()),
    Array.filter((toolkit) => toolkit.length > 0),
    Array.dedupe,
  );

const scopeClause = (toolkits: ReadonlyArray<string>) =>
  Array.isNonEmptyReadonlyArray(toolkits) ? [inList("toolkit", toolkits)] : [];

const KNOWN_READ_ONLY_DOCUMENT_IDS = Array.map(KNOWN_READ_ONLY_TOOL_SLUGS, composioDocumentId);

const readOnlyClause = (scope: RunnableScope) =>
  scope.readOnly === true
    ? [`(readOnly = true OR ${inList("id", KNOWN_READ_ONLY_DOCUMENT_IDS)})`]
    : [];

export const readOnlyAllows =
  (scope: RunnableScope) => (tool: { readonly slug: string; readonly readOnly: boolean }) =>
    scope.readOnly !== true || isReadOnlyTool(tool);

const composioClause = (scope: RunnableScope) => {
  const connected = [...scope.composio.keys()];
  const runnable = Array.isNonEmptyReadonlyArray(connected)
    ? `(noAuth = true OR ${inList("toolkit", connected)})`
    : "noAuth = true";

  return `(source = "composio" AND deprecated = false AND ${runnable})`;
};

export const runnableMcpDocumentIds = (scope: RunnableScope) =>
  pipe(
    scope.mcp,
    Array.flatMap((connector) => connector.tools),
    Array.filter((tool) => scope.mode === "attended" || !tool.requiresApproval),
    Array.filter(readOnlyAllows(scope)),
    Array.map((tool) => tool.documentId),
  );

const mcpClauses = (scope: RunnableScope) => {
  const ids = runnableMcpDocumentIds(scope);

  return Array.isNonEmptyReadonlyArray(ids) ? [`(source = "mcp" AND ${inList("id", ids)})`] : [];
};

export interface ScopedFilterOptions {
  readonly scope: RunnableScope;
  readonly toolkits: ReadonlyArray<string>;
}

export const runnableFilter = ({ scope, toolkits }: ScopedFilterOptions) =>
  Array.join(
    [
      `(${Array.join([composioClause(scope), ...mcpClauses(scope)], " OR ")})`,
      ...readOnlyClause(scope),
      ...scopeClause(toolkits),
    ],
    " AND ",
  );

export const suggestionFilter = ({ scope, toolkits }: ScopedFilterOptions) => {
  const connected = [...scope.composio.keys()];
  const excluded = Array.isNonEmptyReadonlyArray(connected)
    ? [`toolkit NOT IN [${Array.join(Array.map(connected, quoted), ", ")}]`]
    : [];

  return Array.join(
    [
      `source = "composio"`,
      "deprecated = false",
      "noAuth = false",
      ...excluded,
      ...scopeClause(toolkits),
    ],
    " AND ",
  );
};

export interface HybridQueryOptions {
  readonly query: string;
  readonly filter: string;
  readonly limit: number;
  readonly tuning: ConnectorSearchTuning;
}

export const hybridQuery = ({
  query,
  filter,
  limit,
  tuning,
}: HybridQueryOptions): Omit<MultiSearchQuery, "indexUid"> => ({
  q: query,
  filter,
  limit,
  showRankingScore: true,
  matchingStrategy: "frequency",
  hybrid: {
    embedder: EMBEDDER_NAME_BY_INDEX.connectorTools,
    semanticRatio: tuning.semanticRatio,
  },
});
