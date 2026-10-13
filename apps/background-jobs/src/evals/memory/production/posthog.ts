import type {
  ProductionTimeRange,
  ProductionTraceCount,
  ProductionTraceMetadata,
  ProductionTracePayload,
} from "#evals/memory/production/types";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { MemorySourceKindLiteral } from "@reintersect/agent-memory";
import {
  Array,
  Config,
  Duration,
  Effect,
  HashSet,
  Option,
  pipe,
  Redacted,
  Schedule,
  Schema,
} from "effect";
import { describeParseIssues, PRODUCTION_PAYLOAD_FRAMING } from "#evals/memory/production/payload";

export const PRODUCTION_POSTHOG_HOST = "https://eu.posthog.com";

export const PRODUCTION_POSTHOG_PROJECT_ID = 51_157;

export const PRODUCTION_EVENT = "$ai_generation";

export const PRODUCTION_SPAN_NAME = "memory_extraction_initial";

export const PRODUCTION_EVENT_FILTERS = [
  "properties.memory_call = 'initial'",
  "properties.billing = 'provider'",
] as const;

const METADATA_PAGE_ROWS = 1000;

const QUERY_NAME = "memory-production-export";

const TRACE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;

const TRANSIENT_STATUS_FLOOR = 500;

const TOO_MANY_REQUESTS = 429;

const QUERY_RETRY = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

export class ProductionPosthogQueryError extends Schema.TaggedError<ProductionPosthogQueryError>()(
  "ProductionPosthogQueryError",
  { query: Schema.String, status: Schema.Number, detail: Schema.String },
) {}

export class ProductionPosthogRowError extends Schema.TaggedError<ProductionPosthogRowError>()(
  "ProductionPosthogRowError",
  { query: Schema.String, issues: Schema.String },
) {}

const HogQLResponseSchema = Schema.Struct({
  results: Schema.Array(Schema.Array(Schema.Unknown)),
});

const HogQLErrorSchema = Schema.Struct({ detail: Schema.optional(Schema.String) });

const isTransient = (error: ProductionPosthogQueryError) =>
  error.status === 0 ||
  error.status === TOO_MANY_REQUESTS ||
  error.status >= TRANSIENT_STATUS_FLOOR;

interface RunHogQLOptions<A, I> {
  readonly name: string;
  readonly query: string;
  readonly row: Schema.Schema<A, I>;
}

const runHogQL = Effect.fn("evals.memory.production.hogql")(function* <A, I>({
  name,
  query,
  row,
}: RunHogQLOptions<A, I>) {
  const client = yield* HttpClient.HttpClient;
  const apiKey = yield* Config.redacted("POSTHOG_PERSONAL_API_KEY");

  const request = HttpClientRequest.post(
    `${PRODUCTION_POSTHOG_HOST}/api/projects/${PRODUCTION_POSTHOG_PROJECT_ID}/query/`,
  ).pipe(
    HttpClientRequest.bearerToken(Redacted.value(apiKey)),
    HttpClientRequest.bodyUnsafeJson({ query: { kind: "HogQLQuery", query }, name: QUERY_NAME }),
  );
  const response = yield* client.execute(request).pipe(
    Effect.catchTags({
      RequestError: () =>
        Effect.fail(
          new ProductionPosthogQueryError({ query: name, status: 0, detail: "transport" }),
        ),
      ResponseError: (error) =>
        Effect.fail(
          new ProductionPosthogQueryError({
            query: name,
            status: error.response.status,
            detail: error.reason,
          }),
        ),
    }),
    Effect.flatMap((received) =>
      received.status === 200
        ? Effect.succeed(received)
        : HttpClientResponse.schemaBodyJson(HogQLErrorSchema)(received).pipe(
            Effect.map(({ detail }) => detail ?? "no detail"),
            Effect.orElseSucceed(() => "unreadable error body"),
            Effect.flatMap((detail) =>
              Effect.fail(
                new ProductionPosthogQueryError({ query: name, status: received.status, detail }),
              ),
            ),
          ),
    ),
    Effect.retry({ schedule: QUERY_RETRY, while: isTransient }),
  );
  const body = yield* HttpClientResponse.schemaBodyJson(HogQLResponseSchema)(response).pipe(
    Effect.mapError(
      () => new ProductionPosthogRowError({ query: name, issues: "response body did not decode" }),
    ),
  );

  return yield* Schema.decodeUnknown(Schema.Array(row))(body.results).pipe(
    Effect.mapError(
      (error) => new ProductionPosthogRowError({ query: name, issues: describeParseIssues(error) }),
    ),
  );
});

export const isSafeTraceId = (traceId: string) => TRACE_ID_PATTERN.test(traceId);

const traceIdList = (traceIds: ReadonlyArray<string>) =>
  Array.join(
    Array.map(Array.filter(traceIds, isSafeTraceId), (traceId) => `'${traceId}'`),
    ", ",
  );

export const productionEventFilter = (range: ProductionTimeRange) =>
  Array.join(
    [
      `event = '${PRODUCTION_EVENT}'`,
      `timestamp >= fromUnixTimestamp64Milli(${Math.floor(range.startMs)})`,
      `timestamp < fromUnixTimestamp64Milli(${Math.floor(range.endMs)})`,
      `properties.$ai_span_name = '${PRODUCTION_SPAN_NAME}'`,
      ...PRODUCTION_EVENT_FILTERS,
    ],
    " AND ",
  );

const MetadataRowSchema = Schema.Tuple(
  Schema.String,
  Schema.Number,
  Schema.String,
  Schema.NullOr(Schema.String),
  Schema.NullOr(Schema.String),
  Schema.NullOr(Schema.Number),
  Schema.NullOr(Schema.Number),
  Schema.NullOr(Schema.Number),
  Schema.Number,
);

export type MetadataRow = typeof MetadataRowSchema.Type;

const isKnownKind = Schema.is(MemorySourceKindLiteral);

const metadataQuery = (range: ProductionTimeRange) =>
  `SELECT properties.$ai_trace_id, toUnixTimestamp64Milli(timestamp), properties.memory_source_kind, properties.$ai_model, properties.$ai_prompt_version, toFloat(properties.$ai_total_cost_usd), toFloat(properties.$ai_input_tokens), toFloat(properties.$ai_output_tokens), if(ifNull(properties.$ai_is_error = true, false), 1, 0) FROM events WHERE ${productionEventFilter(range)} ORDER BY timestamp LIMIT ${METADATA_PAGE_ROWS}`;

const metadataOf = ([
  traceId,
  atMs,
  kind,
  model,
  promptVersion,
  costUsd,
  inputTokens,
  outputTokens,
  isError,
]: MetadataRow) =>
  isKnownKind(kind)
    ? Option.some<ProductionTraceMetadata>({
        traceId,
        atMs,
        sourceKind: kind,
        model: model ?? "unknown",
        promptVersion,
        costUsd: costUsd ?? 0,
        inputTokens: inputTokens ?? 0,
        outputTokens: outputTokens ?? 0,
        isError: isError === 1,
      })
    : Option.none();

export interface MetadataCursor {
  readonly cursorMs: number;
  readonly seenAtCursor: HashSet.HashSet<string>;
  readonly done: boolean;
  readonly rows: ReadonlyArray<MetadataRow>;
}

export interface MetadataPageStep {
  readonly cursor: MetadataCursor;
  readonly page: ReadonlyArray<MetadataRow>;
}

export const advanceMetadataCursor = ({ cursor, page }: MetadataPageStep): MetadataCursor => {
  const fresh = Array.filter(page, ([traceId]) => !HashSet.has(cursor.seenAtCursor, traceId));
  const nextMs = Option.getOrElse(
    Option.map(Array.last(page), ([, atMs]) => atMs),
    () => cursor.cursorMs,
  );
  const atNext = Array.filterMap(page, ([traceId, atMs]) =>
    atMs === nextMs ? Option.some(traceId) : Option.none(),
  );

  return {
    cursorMs: nextMs,
    seenAtCursor:
      nextMs === cursor.cursorMs
        ? HashSet.union(cursor.seenAtCursor, HashSet.fromIterable(atNext))
        : HashSet.fromIterable(atNext),
    done: page.length < METADATA_PAGE_ROWS || Array.isEmptyReadonlyArray(fresh),
    rows: Array.appendAll(cursor.rows, fresh),
  };
};

const metadataStart = (range: ProductionTimeRange): MetadataCursor => ({
  cursorMs: range.startMs,
  seenAtCursor: HashSet.empty(),
  done: false,
  rows: [],
});

export const fetchProductionMetadata = (range: ProductionTimeRange) =>
  Effect.iterate(metadataStart(range), {
    while: ({ done }) => !done,
    body: (cursor) =>
      runHogQL({
        name: "metadata",
        query: metadataQuery({ startMs: cursor.cursorMs, endMs: range.endMs }),
        row: MetadataRowSchema,
      }).pipe(Effect.map((page) => advanceMetadataCursor({ cursor, page }))),
  }).pipe(
    Effect.map(({ rows }) => {
      const traces = Array.filterMap(rows, metadataOf);

      return { traces, unknownKinds: rows.length - traces.length };
    }),
  );

const messageText = (column: string) =>
  `if(JSONType(coalesce(${column}, '[]'), 1, 'content') = 'Array', arrayStringConcat(arrayMap(part -> JSONExtractString(part, 'text'), JSONExtractArrayRaw(coalesce(${column}, '[]'), 1, 'content')), ''), JSONExtractString(coalesce(${column}, '[]'), 1, 'content'))`;

const aiEventsFilter = (traceIds: ReadonlyArray<string>) =>
  `trace_id IN (${traceIdList(traceIds)}) AND event = '${PRODUCTION_EVENT}' AND span_name = '${PRODUCTION_SPAN_NAME}'`;

const CountRowSchema = Schema.Tuple(Schema.String, Schema.Number, Schema.Number);

export const fetchProductionCounts = Effect.fn("evals.memory.production.counts")(function* (
  traceIds: ReadonlyArray<string>,
) {
  if (Array.isEmptyReadonlyArray(traceIds)) return Array.empty<ProductionTraceCount>();

  const rows = yield* runHogQL({
    name: "counts",
    query: `SELECT trace_id, JSONLength(out, 'memories'), if(JSONHas(out, 'memories'), 1, 0) FROM (SELECT trace_id, ${messageText("output_choices")} AS out FROM posthog.ai_events WHERE ${aiEventsFilter(traceIds)}) LIMIT ${traceIds.length * 2}`,
    row: CountRowSchema,
  });

  return Array.map(
    rows,
    ([traceId, memoryCount, hasMemories]): ProductionTraceCount => ({
      traceId,
      memoryCount,
      hasMemories: hasMemories === 1,
    }),
  );
});

const PayloadRowSchema = Schema.Tuple(
  Schema.String,
  Schema.Number,
  Schema.String,
  Schema.Number,
  Schema.Number,
);

const framingPosition = `position(text, '${PRODUCTION_PAYLOAD_FRAMING}')`;

export const productionPayloadQuery = (traceIds: ReadonlyArray<string>) =>
  `SELECT trace_id, ${framingPosition}, substring(text, ${framingPosition} + ${PRODUCTION_PAYLOAD_FRAMING.length}, length(text)), JSONLength(out, 'memories'), if(JSONHas(out, 'memories'), 1, 0) FROM (SELECT trace_id, ${messageText("input")} AS text, ${messageText("output_choices")} AS out FROM posthog.ai_events WHERE ${aiEventsFilter(traceIds)}) LIMIT ${traceIds.length * 2}`;

export const fetchProductionPayloads = Effect.fn("evals.memory.production.payloads")(function* (
  traceIds: ReadonlyArray<string>,
) {
  if (Array.isEmptyReadonlyArray(traceIds)) return Array.empty<ProductionTracePayload>();

  const rows = yield* runHogQL({
    name: "payloads",
    query: productionPayloadQuery(traceIds),
    row: PayloadRowSchema,
  });

  return pipe(
    rows,
    Array.dedupeWith(([left], [right]) => left === right),
    Array.map(
      ([traceId, framingAt, payload, memoryCount, hasMemories]): ProductionTracePayload => ({
        traceId,
        framingAt,
        payload,
        memoryCount,
        hasMemories: hasMemories === 1,
      }),
    ),
  );
});
