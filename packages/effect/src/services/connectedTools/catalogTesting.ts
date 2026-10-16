import type { MultiSearchQuery } from "meilisearch";
import type { ConnectorToolsIndexDocument } from "#types/index";
import type { CatalogTool } from "./catalogComposio";
import { Array, Effect, HashSet, Layer, Option, Order, Predicate, pipe, Record, Ref } from "effect";
import { MeilisearchService } from "#services/meilisearch";

type Token = string;

type Parsed = readonly [boolean, number];

const TOKEN_PATTERN = /\s*(\(|\)|\[|\]|,|=|"(?:[^"\\]|\\.)*"|[A-Za-z_][A-Za-z0-9_]*)/gy;

const tokenize = (filter: string): ReadonlyArray<Token> =>
  Array.map(Array.fromIterable(filter.matchAll(TOKEN_PATTERN)), (match) => match[1] ?? "");

const literalOf = (token: Token): unknown =>
  token === "true" || token === "false" ? token === "true" : JSON.parse(token);

const fieldOf = (document: ConnectorToolsIndexDocument, field: string) =>
  Record.get(document as unknown as Record.ReadonlyRecord<string, unknown>, field).pipe(
    Option.getOrNull,
  );

const listAt = (tokens: ReadonlyArray<Token>, start: number) => {
  const end = tokens.indexOf("]", start);

  return {
    values: pipe(
      tokens.slice(start + 1, end),
      Array.filter((token) => token !== ","),
      Array.map(literalOf),
    ),
    next: end + 1,
  };
};

const comparison = (
  tokens: ReadonlyArray<Token>,
  index: number,
  document: ConnectorToolsIndexDocument,
): Parsed => {
  const value = fieldOf(document, tokens[index] ?? "");
  const operator = tokens[index + 1];

  if (operator === "=") return [value === literalOf(tokens[index + 2] ?? "null"), index + 3];

  const negated = operator === "NOT";
  const { values, next } = listAt(tokens, index + (negated ? 3 : 2));

  return [Array.contains(values, value) !== negated, next];
};

const unary = (
  tokens: ReadonlyArray<Token>,
  index: number,
  document: ConnectorToolsIndexDocument,
): Parsed => {
  if (tokens[index] !== "(") return comparison(tokens, index, document);

  const [result, next] = disjunction(tokens, index + 1, document);

  return [result, next + 1];
};

const conjunction = (
  tokens: ReadonlyArray<Token>,
  index: number,
  document: ConnectorToolsIndexDocument,
): Parsed => {
  const [left, next] = unary(tokens, index, document);

  if (tokens[next] !== "AND") return [left, next];

  const [right, after] = conjunction(tokens, next + 1, document);

  return [left && right, after];
};

const disjunction = (
  tokens: ReadonlyArray<Token>,
  index: number,
  document: ConnectorToolsIndexDocument,
): Parsed => {
  const [left, next] = conjunction(tokens, index, document);

  if (tokens[next] !== "OR") return [left, next];

  const [right, after] = disjunction(tokens, next + 1, document);

  return [left || right, after];
};

export const matchesFilter = (filter: unknown, document: ConnectorToolsIndexDocument) =>
  !Predicate.isString(filter) ||
  filter.length === 0 ||
  disjunction(tokenize(filter), 0, document)[0];

const words = (text: string) =>
  Array.filter(text.toLowerCase().split(/[^a-z0-9]+/), (word) => word.length > 2);

export const keywordScore = (query: string, document: ConnectorToolsIndexDocument) => {
  const wanted = words(query);
  const present = HashSet.fromIterable(
    words(
      [document.name, document.description, document.toolkitName, ...document.argumentNames].join(
        " ",
      ),
    ),
  );

  return wanted.length === 0
    ? 0
    : Array.filter(wanted, (word) => HashSet.has(present, word)).length / wanted.length;
};

const BY_SCORE = Order.reverse(
  Order.mapInput(Order.number, (hit: { readonly _rankingScore: number }) => hit._rankingScore),
);

const resultOf = (
  documents: ReadonlyArray<ConnectorToolsIndexDocument>,
  query: MultiSearchQuery,
) => {
  const matching = Array.filter(documents, (document) => matchesFilter(query.filter, document));
  const facets = query.facets ?? [];
  const text = query.q ?? "";
  const ranked =
    text.length === 0
      ? Array.map(matching, (document) => ({ ...document, _rankingScore: 1 }))
      : pipe(
          matching,
          Array.map((document) => ({ ...document, _rankingScore: keywordScore(text, document) })),
          Array.filter((hit) => hit._rankingScore > 0),
          Array.sort(BY_SCORE),
        );
  const offset = query.offset ?? 0;

  return {
    indexUid: query.indexUid,
    query: text,
    processingTimeMs: 0,
    hits: ranked.slice(offset, offset + (query.limit ?? 20)),
    facetDistribution: Record.fromEntries(
      Array.map(
        facets,
        (facet) =>
          [
            facet,
            Record.map(
              Array.groupBy(matching, (document) => String(fieldOf(document, facet))),
              (group) => group.length,
            ),
          ] as const,
      ),
    ),
  };
};

export const makeConnectorToolsIndex = Effect.fn("connectedTools.testing.index")(function* (
  initial: ReadonlyArray<ConnectorToolsIndexDocument>,
) {
  const store = yield* Ref.make(initial);
  const searches = yield* Ref.make<ReadonlyArray<MultiSearchQuery>>([]);

  const task = {
    taskUid: 1,
    indexUid: "connectorTools",
    status: "enqueued",
    type: "x",
    enqueuedAt: "",
  };
  const upsert = (documents: ReadonlyArray<Partial<ConnectorToolsIndexDocument>>) =>
    Ref.update(store, (current) =>
      Array.reduce(documents, current, (all, document) =>
        Option.match(
          Array.findFirstIndex(all, (existing) => existing.id === document.id),
          {
            onNone: () => [...all, document as ConnectorToolsIndexDocument],
            onSome: (index) =>
              Array.replace(all, index, {
                ...(all[index] as ConnectorToolsIndexDocument),
                ...document,
              }),
          },
        ),
      ),
    ).pipe(Effect.as(task));
  const remove = (params: unknown) =>
    Ref.update(store, (current) =>
      Array.filter(current, (document) =>
        globalThis.Array.isArray(params)
          ? !Array.contains(params as ReadonlyArray<string>, document.id)
          : !matchesFilter((params as { readonly filter?: string }).filter, document),
      ),
    ).pipe(Effect.as(task));

  const layer = Layer.succeed(MeilisearchService, {
    multiSearch: (params: { readonly queries: ReadonlyArray<MultiSearchQuery> }) =>
      Effect.gen(function* () {
        yield* Ref.update(searches, (current) => [...current, ...params.queries]);

        const documents = yield* Ref.get(store);

        return { results: Array.map(params.queries, (query) => resultOf(documents, query)) };
      }),
    waitForTask: () => Effect.void,
    connectorTools: {
      addDocuments: upsert,
      updateDocument: (document: Partial<ConnectorToolsIndexDocument>) => upsert([document]),
      deleteDocuments: remove,
    },
  } as unknown as MeilisearchService);

  return { layer, documents: Ref.get(store), searches: Ref.get(searches) };
});

export interface CatalogToolFixture {
  readonly slug: string;
  readonly toolkit: string;
  readonly name?: string;
  readonly description?: string;
  readonly tags?: ReadonlyArray<string>;
  readonly version?: string;
  readonly deprecated?: boolean;
  readonly noAuth?: boolean;
  readonly properties?: ReadonlyArray<string>;
}

export const catalogTool = ({
  slug,
  toolkit,
  name = slug,
  description = `${name} tool.`,
  tags = [],
  version = "20261001_00",
  deprecated = false,
  noAuth = false,
  properties = [],
}: CatalogToolFixture): CatalogTool => ({
  slug,
  name,
  description,
  input_parameters: {
    type: "object",
    properties: Record.fromEntries(
      Array.map(properties, (property) => [property, { type: "string", description: property }]),
    ),
    required: Array.take(properties, 1),
  },
  tags,
  toolkit: { slug: toolkit, name: toolkit },
  version,
  is_deprecated: deprecated,
  no_auth: noAuth,
});
