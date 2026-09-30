import type { MultiSearchQuery, RecordAny } from "meilisearch";
import { Effect, Array as EffectArray, Option, pipe, Schema } from "effect";
import { getCallRecapPermalink } from "#schema/index";
import {
  CallSummaryDocumentKindSchema,
  CallsIndexDocumentKindSchema,
  EMBEDDER_NAME_BY_INDEX,
} from "#types/index";
import { appUrl } from "#utils/index";
import { MeilisearchService } from "./meilisearch";

export const CALL_DOCUMENT_ID_PREFIX = {
  call: "call_",
  summary: "callsum_",
  turn: "callturn_",
  chat: "callchat_",
} as const;

const partSuffix = (part: number | undefined) =>
  part === undefined || part === 0 ? "" : `_p${part}`;

export const callDocumentId = (callId: string) => `${CALL_DOCUMENT_ID_PREFIX.call}${callId}`;

export interface CallTurnDocumentIdOptions {
  readonly callId: string;
  readonly firstSeq: number;
  readonly part?: number;
}

export const callTurnDocumentId = ({ callId, firstSeq, part }: CallTurnDocumentIdOptions) =>
  `${CALL_DOCUMENT_ID_PREFIX.turn}${callId}_${firstSeq}${partSuffix(part)}`;

export const callChatDocumentId = (messageId: string, part?: number) =>
  `${CALL_DOCUMENT_ID_PREFIX.chat}${messageId}${partSuffix(part)}`;

export interface CallSummaryDocumentIdOptions {
  readonly callId: string;
  readonly summaryKind: string;
  readonly index: number;
}

export const callSummaryDocumentId = ({
  callId,
  summaryKind,
  index,
}: CallSummaryDocumentIdOptions) =>
  `${CALL_DOCUMENT_ID_PREFIX.summary}${callId}_${summaryKind}_${index}`;

const CALL_TURN_SEGMENT_PATTERN = /^callturn_[^_]+_(\d+)(?:_p\d+)?$/u;

export const callTurnSegmentSeq = (documentId: string) =>
  pipe(Option.fromNullable(CALL_TURN_SEGMENT_PATTERN.exec(documentId)?.[1]), Option.map(Number));

const CALLS_INDEX_UID = "calls";
const CALLS_SEMANTIC_RATIO = 0.5;
const CALLS_CROP_LENGTH = 40;
const CALLS_OVER_FETCH = 3;
const CALL_CITATION_SOURCE = "citation";

export interface CallsAccess {
  readonly circleIds: ReadonlyArray<string>;
  readonly orgId: string;
}

export const callsAccessFilter = ({ circleIds, orgId }: CallsAccess) =>
  `orgId = ${JSON.stringify(orgId)} AND circleIds IN ${JSON.stringify(circleIds)}`;

export interface SearchCallsOptions {
  readonly access: CallsAccess;
  readonly circleId?: string;
  readonly fromMs?: number;
  readonly keywordOnly: boolean;
  readonly limit: number;
  readonly query: string;
  readonly toMs?: number;
}

const CallSearchHit = Schema.Struct({
  id: Schema.String,
  kind: CallsIndexDocumentKindSchema,
  callId: Schema.String,
  postId: Schema.String,
  teamSlug: Schema.String,
  title: Schema.String,
  text: Schema.String,
  createdAt: Schema.Number,
  speakerName: Schema.NullOr(Schema.String),
  summaryKind: Schema.NullOr(CallSummaryDocumentKindSchema),
  segmentSeq: Schema.NullOr(Schema.Number),
  messageId: Schema.NullOr(Schema.String),
  _formatted: Schema.optional(Schema.Struct({ text: Schema.optional(Schema.String) })),
  _rankingScore: Schema.optional(Schema.Number),
});

const searchFilter = ({ access, circleId, fromMs, toMs }: SearchCallsOptions) =>
  [
    callsAccessFilter(access),
    ...(circleId === undefined ? [] : [`circleIds = ${JSON.stringify(circleId)}`]),
    ...(fromMs === undefined ? [] : [`createdAt >= ${fromMs}`]),
    ...(toMs === undefined ? [] : [`createdAt <= ${toMs}`]),
  ].join(" AND ");

const searchQuery = (options: SearchCallsOptions): MultiSearchQuery => ({
  indexUid: CALLS_INDEX_UID,
  q: options.query,
  filter: searchFilter(options),
  limit: options.limit * CALLS_OVER_FETCH,
  attributesToCrop: ["text"],
  cropLength: CALLS_CROP_LENGTH,
  showRankingScore: true,
  ...(options.keywordOnly
    ? {}
    : {
        hybrid: {
          embedder: EMBEDDER_NAME_BY_INDEX.calls,
          semanticRatio: CALLS_SEMANTIC_RATIO,
        },
      }),
});

const callHit = (hit: typeof CallSearchHit.Type) => ({
  callId: hit.callId,
  date: hit.createdAt,
  documentId: hit.id,
  kind: hit.kind,
  messageId: hit.messageId,
  postId: hit.postId,
  score: hit._rankingScore ?? 0,
  segmentSeq: hit.segmentSeq,
  snippet: hit._formatted?.text ?? hit.text,
  speakerName: hit.speakerName,
  summaryKind: hit.summaryKind,
  teamSlug: hit.teamSlug,
  title: hit.title,
});

export type CallHit = ReturnType<typeof callHit>;

export const searchCalls = Effect.fn("calls.search")(function* (options: SearchCallsOptions) {
  const meilisearch = yield* MeilisearchService;

  if (options.access.circleIds.length === 0) return EffectArray.empty<CallHit>();

  const response = yield* meilisearch.multiSearch<RecordAny>({ queries: [searchQuery(options)] });
  const hits = yield* Schema.decodeUnknown(Schema.Array(CallSearchHit))(
    pipe(
      EffectArray.head(response.results),
      Option.map((result) => result.hits),
      Option.getOrElse(() => EffectArray.empty<RecordAny>()),
    ),
  );
  const calls = pipe(
    hits,
    EffectArray.map(callHit),
    EffectArray.dedupeWith((left, right) => left.callId === right.callId),
    EffectArray.take(options.limit),
  );

  yield* Effect.annotateCurrentSpan({ "calls.hits": hits.length, "calls.calls": calls.length });

  return calls;
});

export type CallPermalinkTarget = Pick<
  CallHit,
  "callId" | "kind" | "messageId" | "postId" | "segmentSeq" | "teamSlug"
>;

export const callHitPermalink = ({
  callId,
  kind,
  messageId,
  postId,
  segmentSeq,
  teamSlug,
}: CallPermalinkTarget) =>
  getCallRecapPermalink({
    origin: appUrl,
    callId,
    postId,
    teamSlug,
    segment: segmentSeq,
    message: messageId,
    pane: kind === "turn" ? "transcript" : null,
    source: CALL_CITATION_SOURCE,
  });
