import type { RunnableScope } from "./catalogTypes";
import type { ConnectorSearchTuning } from "./searchQuery";
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";
import { composioDocumentId } from "./catalogDocuments";
import {
  type ConnectorToolHit,
  getConnectorToolDocuments,
  getConnectorToolDocumentsWithin,
  searchConnectorToolHits,
} from "./catalogIndex";
import { WEB_SEARCH_TOOLKIT, type WebPin, webPinOf } from "./searchIntent";
import { namedBy, orderHits, scoreOf } from "./searchOrder";
import {
  DEFAULT_SEARCH_TUNING,
  hybridQuery,
  readOnlyAllows,
  runnableFilter,
  scopedToolkits,
  suggestionFilter,
} from "./searchQuery";
import { composeRelated, referencedSlugs } from "./searchRelated";
import { type RerankOutcome, readRerankEnabled, rerankHits } from "./searchRerank";

const SUGGESTION_CANDIDATES = 12;

const SUGGESTION_MIN_SCORE = 0.6;

export interface ConnectorSearchQuery {
  readonly use_case: string;
  readonly known_fields?: string;
}

export interface RankedQuery {
  readonly index: number;
  readonly useCase: string;
  readonly primary: ReadonlyArray<ConnectorToolHit>;
  readonly related: ReadonlyArray<ConnectorToolHit>;
  readonly pin: Option.Option<WebPin>;
  readonly rerank: RerankOutcome;
}

export interface SuggestionCandidate {
  readonly toolkit: string;
  readonly name: string;
  readonly score: number;
}

export interface RankedSearch {
  readonly queries: ReadonlyArray<RankedQuery>;
  readonly suggestions: ReadonlyArray<SuggestionCandidate>;
}

export interface RankConnectorToolsOptions {
  readonly scope: RunnableScope;
  readonly queries: ReadonlyArray<ConnectorSearchQuery>;
  readonly toolkits?: ReadonlyArray<string>;
  readonly tuning?: Partial<ConnectorSearchTuning>;
  readonly rerank?: boolean;
}

const allowsWebPins = (toolkits: ReadonlyArray<string>) =>
  toolkits.length === 0 || Array.contains(toolkits, WEB_SEARCH_TOOLKIT);

interface SuggestionsOfOptions {
  readonly query: ConnectorSearchQuery;
  readonly candidates: ReadonlyArray<ConnectorToolHit>;
  readonly bestRunnableScore: number;
  readonly pin: Option.Option<WebPin>;
}

const suggestionsOf = ({ query, candidates, bestRunnableScore, pin }: SuggestionsOfOptions) =>
  pipe(
    Array.dedupeWith(candidates, (left, right) => left.toolkit === right.toolkit),
    Array.filter(
      (hit) =>
        namedBy(query)(hit) ||
        (Option.isNone(pin) && scoreOf(hit) >= Math.max(bestRunnableScore, SUGGESTION_MIN_SCORE)),
    ),
    Array.map(
      (hit): SuggestionCandidate => ({
        toolkit: hit.toolkit,
        name: hit.toolkitName,
        score: scoreOf(hit),
      }),
    ),
  );

const BY_SCORE_DESC = Order.reverse(
  Order.mapInput(Order.number, (candidate: SuggestionCandidate) => candidate.score),
);

export const rankConnectorTools = Effect.fn("connectedTools.search.rank")(function* ({
  scope,
  queries,
  toolkits = [],
  tuning: overrides = {},
  rerank,
}: RankConnectorToolsOptions) {
  const tuning = { ...DEFAULT_SEARCH_TUNING, ...overrides };
  const enabled = yield* Option.match(Option.fromNullable(rerank), {
    onNone: () => readRerankEnabled,
    onSome: Effect.succeed,
  });
  const scoped = scopedToolkits(toolkits);
  const runnable = runnableFilter({ scope, toolkits: scoped });
  const unconnected = suggestionFilter({ scope, toolkits: scoped });
  const pins = Array.map(queries, (query) =>
    Option.filter(webPinOf(query.use_case), () => allowsWebPins(scoped)),
  );
  const pinnedIds = pipe(
    Array.getSomes(pins),
    Array.flatMap((pin) => pin.slugs),
    Array.dedupe,
    Array.map(composioDocumentId),
  );

  const [results, pinnedDocuments] = yield* Effect.all(
    [
      searchConnectorToolHits([
        ...Array.map(queries, (query) =>
          hybridQuery({
            query: query.use_case,
            filter: runnable,
            limit: tuning.candidateLimit,
            tuning,
          }),
        ),
        ...Array.map(queries, (query) =>
          hybridQuery({
            query: query.use_case,
            filter: unconnected,
            limit: SUGGESTION_CANDIDATES,
            tuning,
          }),
        ),
      ]),
      getConnectorToolDocuments(pinnedIds),
    ],
    { concurrency: 2 },
  );
  const pinned = Array.filter(
    pinnedDocuments,
    (hit) => !hit.deprecated && readOnlyAllows(scope)(hit),
  );
  const reranked = yield* Effect.forEach(
    queries,
    (query, index) =>
      rerankHits({
        query,
        hits: orderHits({
          query,
          hits: results[index] ?? [],
          pin: pins[index] ?? Option.none(),
          pinned,
        }),
        pinned: Option.isSome(pins[index] ?? Option.none()),
        enabled,
      }),
    { concurrency: "unbounded" },
  );
  const ordered = Array.map(reranked, ({ hits }) => hits);
  const references = Array.map(ordered, (hits) =>
    Array.flatMap(Array.take(hits, tuning.primaryLimit), referencedSlugs),
  );

  const referencedHits = yield* getConnectorToolDocumentsWithin({
    ids: pipe(references, Array.flatten, Array.dedupe, Array.map(composioDocumentId)),
    filter: runnable,
  });
  const referencedBySlug = HashMap.fromIterable(
    Array.map(referencedHits, (hit) => [hit.slug, hit] as const),
  );

  const ranked = Array.map(queries, (query, index): RankedQuery => {
    const hits = ordered[index] ?? [];
    const primary = Array.take(hits, tuning.primaryLimit);

    return {
      index,
      useCase: query.use_case,
      primary,
      related: composeRelated({
        primary,
        rest: Array.drop(hits, tuning.primaryLimit),
        referenced: Array.filterMap(references[index] ?? [], (slug) =>
          HashMap.get(referencedBySlug, slug),
        ),
        limit: tuning.relatedLimit,
      }),
      pin: pins[index] ?? Option.none(),
      rerank: reranked[index]?.outcome ?? "skipped",
    };
  });
  const suggestions = pipe(
    queries,
    Array.flatMap((query, index) =>
      suggestionsOf({
        query,
        candidates: results[queries.length + index] ?? [],
        bestRunnableScore: pipe(
          results[index] ?? [],
          Array.map(scoreOf),
          Array.reduce(0, (best, score) => Math.max(best, score)),
        ),
        pin: pins[index] ?? Option.none(),
      }),
    ),
    Array.sort(BY_SCORE_DESC),
    Array.dedupeWith((left, right) => left.toolkit === right.toolkit),
    Array.take(tuning.suggestionLimit),
  );

  yield* Effect.annotateCurrentSpan({
    "connectedTools.queries": Array.map(queries, (query) => query.use_case),
    "connectedTools.results": Array.map(ranked, ({ primary, related }) =>
      Array.join(
        Array.map([...primary, ...related], (hit) => hit.slug),
        ",",
      ),
    ),
    "connectedTools.suggestions": Array.map(suggestions, (suggestion) => suggestion.toolkit),
    "connectedTools.rerank.outcomes": Array.map(reranked, ({ outcome }) => outcome),
  });

  return { queries: ranked, suggestions } satisfies RankedSearch;
});
