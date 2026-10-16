import type { ConnectedToolsMode, ConnectedToolsSearchActor } from "./catalogTypes";
import type { ConnectorSearchQuery } from "./searchRank";
import { Array, Effect } from "effect";
import { readRunnableScope } from "./catalogAccess";
import { failWhenCatalogUnavailable } from "./catalogErrors";
import { readToolkitHealth } from "./health";
import { resultToolkits, shapeSearchOutput } from "./searchOutput";
import { DEFAULT_SEARCH_TUNING } from "./searchQuery";
import { rankConnectorTools } from "./searchRank";

export const SEARCH_MAX_QUERIES = 5;

export interface SearchConnectorToolsOptions {
  readonly actor: ConnectedToolsSearchActor;
  readonly mode: ConnectedToolsMode;
  readonly queries: ReadonlyArray<ConnectorSearchQuery>;
  readonly toolkits?: ReadonlyArray<string>;
}

export const searchConnectorTools = Effect.fn("connectedTools.search")(function* ({
  actor,
  mode,
  queries,
  toolkits = [],
}: SearchConnectorToolsOptions) {
  yield* Effect.annotateCurrentSpan({
    "connectedTools.mode": mode,
    "connectedTools.toolkits": toolkits,
  });

  const scope = yield* readRunnableScope({ actor, mode });
  const ranked = yield* rankConnectorTools({
    scope,
    queries: Array.take(queries, SEARCH_MAX_QUERIES),
    toolkits,
  });
  const health = yield* readToolkitHealth({
    actor,
    connections: scope.composio,
    toolkits: resultToolkits(ranked),
  });

  return shapeSearchOutput({ ranked, scope, health, tuning: DEFAULT_SEARCH_TUNING });
}, failWhenCatalogUnavailable);
