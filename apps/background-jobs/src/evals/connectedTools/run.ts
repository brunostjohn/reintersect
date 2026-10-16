import type { ConnectorSearchTuning, RunnableScope } from "@reintersect/effect/services";
import type { ComposioBaseline, EvalQuery } from "./fixtures";
import type { EvalSubset, QueryOutcome } from "./metrics";
import {
  DEFAULT_SEARCH_TUNING,
  rankConnectorTools,
  shapeSearchOutput,
} from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";

const TOKEN_CHARS = 4;

const RUN_CONCURRENCY = 1;

export const outputTokens = (output: unknown) =>
  Math.ceil(JSON.stringify(output).length / TOKEN_CHARS);

export interface RunQueryOptions {
  readonly query: EvalQuery;
  readonly subset: EvalSubset;
  readonly scope: RunnableScope;
  readonly tuning: ConnectorSearchTuning;
  readonly rerank: boolean;
  readonly composio: Option.Option<ComposioBaseline>;
}

export const runQuery = Effect.fn("evals.connectedTools.runQuery")(function* ({
  query,
  subset,
  scope,
  tuning,
  rerank,
  composio,
}: RunQueryOptions) {
  const started = yield* Clock.currentTimeMillis;
  const ranked = yield* rankConnectorTools({
    scope,
    queries: [
      {
        use_case: query.useCase,
        ...(query.knownFields === undefined ? {} : { known_fields: query.knownFields }),
      },
    ],
    tuning,
    rerank,
  });
  const output = shapeSearchOutput({ ranked, scope, health: new Map(), tuning });
  const finished = yield* Clock.currentTimeMillis;
  const result = Array.head(output.data.results);

  return {
    id: query.id,
    toolkit: query.toolkit,
    subset,
    gold: query.gold,
    primary: Option.match(result, {
      onNone: () => [],
      onSome: (value) => value.primary_tool_slugs,
    }),
    related: Option.match(result, {
      onNone: () => [],
      onSome: (value) => value.related_tool_slugs,
    }),
    tokens: outputTokens(output),
    latencyMs: finished - started,
    rerank: Option.match(Array.head(ranked.queries), {
      onNone: () => "skipped" as const,
      onSome: (value) => value.rerank,
    }),
    composio,
  } satisfies QueryOutcome;
});

export interface RunSetOptions {
  readonly queries: ReadonlyArray<EvalQuery>;
  readonly subsetOf: (query: EvalQuery) => EvalSubset;
  readonly baselineOf: (query: EvalQuery) => Option.Option<ComposioBaseline>;
  readonly scope: RunnableScope;
  readonly tuning?: Partial<ConnectorSearchTuning>;
  readonly rerank: boolean;
}

export const runQuerySet = Effect.fn("evals.connectedTools.runSet")(function* ({
  queries,
  subsetOf,
  baselineOf,
  scope,
  tuning = {},
  rerank,
}: RunSetOptions) {
  const resolved = { ...DEFAULT_SEARCH_TUNING, ...tuning };

  return yield* Effect.forEach(
    queries,
    (query) =>
      runQuery({
        query,
        subset: subsetOf(query),
        scope,
        tuning: resolved,
        rerank,
        composio: baselineOf(query),
      }),
    { concurrency: RUN_CONCURRENCY },
  );
});
