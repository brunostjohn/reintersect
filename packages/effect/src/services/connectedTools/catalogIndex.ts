import type { MultiSearchQuery, RecordAny } from "meilisearch";
import type { MeilisearchError } from "#errors/index";
import type { ConnectorToolsIndexDocument } from "#types/index";
import { Array, Effect, Option, pipe, Record, Schema } from "effect";
import { MeilisearchService } from "#services/meilisearch";

export const CONNECTOR_TOOLS_INDEX = "connectorTools";

const LIST_PAGE_SIZE = 1000;

const WRITE_BATCH_SIZE = 500;

export const ConnectorToolDocument = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  source: Schema.Literal("composio", "mcp"),
  toolkit: Schema.String,
  toolkitName: Schema.String,
  name: Schema.String,
  description: Schema.String,
  argumentNames: Schema.Array(Schema.String),
  argumentText: Schema.String,
  tags: Schema.Array(Schema.String),
  readOnly: Schema.Boolean,
  destructive: Schema.Boolean,
  deprecated: Schema.Boolean,
  version: Schema.String,
  noAuth: Schema.Boolean,
  organizationId: Schema.NullOr(Schema.String),
  connectorId: Schema.NullOr(Schema.String),
  requiresApproval: Schema.Boolean,
  inputSchemaJson: Schema.String,
});

const ConnectorToolHit = Schema.extend(
  ConnectorToolDocument,
  Schema.Struct({ _rankingScore: Schema.optional(Schema.Number) }),
);

export type ConnectorToolHit = typeof ConnectorToolHit.Type;

export const quoted = (value: string) => JSON.stringify(value);

export const inList = (field: string, values: ReadonlyArray<string>) =>
  `${field} IN [${Array.join(Array.map(values, quoted), ", ")}]`;

const hitsOf = (hits: ReadonlyArray<RecordAny>) =>
  Array.filterMap(hits, (hit) => Schema.decodeUnknownOption(ConnectorToolHit)(hit));

export const searchConnectorToolHits = Effect.fn("connectedTools.index.search")(function* (
  queries: ReadonlyArray<Omit<MultiSearchQuery, "indexUid">>,
) {
  const meilisearch = yield* MeilisearchService;

  if (queries.length === 0) return Array.empty<ReadonlyArray<ConnectorToolHit>>();

  const response = yield* meilisearch.multiSearch<RecordAny>({
    queries: Array.map(queries, (query) => ({ ...query, indexUid: CONNECTOR_TOOLS_INDEX })),
  });

  return Array.map(response.results, (result) => hitsOf(result.hits));
});

interface ListPageOptions {
  readonly filter: string;
  readonly offset: number;
}

const listPage = ({
  filter,
  offset,
}: ListPageOptions): Effect.Effect<
  ReadonlyArray<ConnectorToolHit>,
  MeilisearchError,
  MeilisearchService
> =>
  searchConnectorToolHits([{ q: "", filter, limit: LIST_PAGE_SIZE, offset }]).pipe(
    Effect.map((results) => Array.flatten(results)),
    Effect.filterOrElse(
      (hits) => hits.length < LIST_PAGE_SIZE,
      (hits) =>
        Effect.map(listPage({ filter, offset: offset + LIST_PAGE_SIZE }), (rest) => [
          ...hits,
          ...rest,
        ]),
    ),
  );

export const listConnectorToolDocuments = Effect.fn("connectedTools.index.list")((filter: string) =>
  listPage({ filter, offset: 0 }),
);

export const getConnectorToolDocuments = Effect.fn("connectedTools.index.get")(function* (
  ids: ReadonlyArray<string>,
) {
  if (ids.length === 0) return Array.empty<ConnectorToolHit>();

  const results = yield* searchConnectorToolHits([
    { q: "", filter: inList("id", ids), limit: ids.length },
  ]);

  return Array.flatten(results);
});

export interface ConnectorToolDocumentsWithinOptions {
  readonly ids: ReadonlyArray<string>;
  readonly filter: string;
}

export const getConnectorToolDocumentsWithin = Effect.fn("connectedTools.index.getWithin")(
  function* ({ ids, filter }: ConnectorToolDocumentsWithinOptions) {
    if (ids.length === 0) return Array.empty<ConnectorToolHit>();

    const results = yield* searchConnectorToolHits([
      { q: "", filter: `${filter} AND ${inList("id", ids)}`, limit: ids.length },
    ]);

    return Array.flatten(results);
  },
);

export interface FacetCountsOptions {
  readonly facet: "toolkit" | "connectorId";
  readonly filter: string;
}

export const facetCounts = Effect.fn("connectedTools.index.facetCounts")(function* ({
  facet,
  filter,
}: FacetCountsOptions) {
  const meilisearch = yield* MeilisearchService;

  const response = yield* meilisearch.multiSearch<RecordAny>({
    queries: [{ indexUid: CONNECTOR_TOOLS_INDEX, q: "", filter, limit: 0, facets: [facet] }],
  });

  return pipe(
    Array.head(response.results),
    Option.flatMapNullable((result) => result.facetDistribution?.[facet]),
    Option.getOrElse(() => Record.empty<string, number>()),
  );
});

export const upsertConnectorToolDocuments = Effect.fn("connectedTools.index.upsert")(function* (
  documents: ReadonlyArray<ConnectorToolsIndexDocument>,
) {
  const meilisearch = yield* MeilisearchService;

  yield* Effect.annotateCurrentSpan("connectedTools.documents", documents.length);

  return yield* Effect.forEach(Array.chunksOf(documents, WRITE_BATCH_SIZE), (batch) =>
    meilisearch.connectorTools.addDocuments([...batch]),
  );
});

export const deleteConnectorToolDocuments = Effect.fn("connectedTools.index.delete")(function* (
  ids: ReadonlyArray<string>,
) {
  const meilisearch = yield* MeilisearchService;

  yield* Effect.annotateCurrentSpan("connectedTools.documents", ids.length);

  return yield* Effect.forEach(Array.chunksOf(ids, WRITE_BATCH_SIZE), (batch) =>
    meilisearch.connectorTools.deleteDocuments([...batch]),
  );
});

export const deleteConnectorToolDocumentsWhere = Effect.fn("connectedTools.index.deleteWhere")(
  function* (filter: string) {
    const meilisearch = yield* MeilisearchService;

    return yield* meilisearch.connectorTools.deleteDocuments({ filter });
  },
);

export interface UpdateToolVersionOptions {
  readonly id: string;
  readonly version: string;
}

export const updateConnectorToolVersion = Effect.fn("connectedTools.index.updateVersion")(
  function* ({ id, version }: UpdateToolVersionOptions) {
    const meilisearch = yield* MeilisearchService;

    return yield* meilisearch.connectorTools.updateDocument({ id, version });
  },
);
