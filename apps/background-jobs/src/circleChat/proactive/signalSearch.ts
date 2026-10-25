import type { CircleScope } from "#circleChat/types";
import type { CallEvidence, SearchEvidence } from "./types.ts";
import { dev } from "@reintersect/effect";
import {
  callHitPermalink,
  callsAccessFilter,
  MeilisearchService,
} from "@reintersect/effect/services";
import { CallsIndexDocumentKindSchema, EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { byScore, loadConversationEvidence, loadDecisionEvidence } from "./signalEvidence.ts";

export const SIGNAL_MIN_SCORE = 0.5;

export const SIGNAL_SEARCH_LIMIT = 5;

const SIGNAL_SEMANTIC_RATIO = 0.75;

const CALL_EXCERPT_WORDS = 40;

const POST_SEARCHED_ATTRIBUTES = ["titleWithoutMarkdown", "betterTitle", "summaryWithoutMarkdown"];

const CALL_RETRIEVED_ATTRIBUTES = [
  "id",
  "circleIds",
  "kind",
  "callId",
  "postId",
  "teamSlug",
  "title",
  "text",
  "speakerName",
  "speakerProbable",
  "speakerMemberId",
  "segmentSeq",
  "messageId",
];

export const NO_SEARCH_EVIDENCE: SearchEvidence = { decisions: [], conversations: [], calls: [] };

const ScoredIdHit = Schema.Struct({
  id: Schema.String,
  _rankingScore: Schema.optional(Schema.Number),
});

const CallHit = Schema.Struct({
  id: Schema.String,
  circleIds: Schema.Array(Schema.String),
  kind: CallsIndexDocumentKindSchema,
  callId: Schema.String,
  postId: Schema.String,
  teamSlug: Schema.String,
  title: Schema.String,
  text: Schema.String,
  speakerName: Schema.NullOr(Schema.String),
  speakerProbable: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  speakerMemberId: Schema.NullOr(Schema.String),
  segmentSeq: Schema.NullOr(Schema.Number),
  messageId: Schema.NullOr(Schema.String),
  _formatted: Schema.optional(Schema.Struct({ text: Schema.optional(Schema.String) })),
  _rankingScore: Schema.optional(Schema.Number),
});

const hybrid = (embedder: string) =>
  dev ? {} : { hybrid: { embedder, semanticRatio: SIGNAL_SEMANTIC_RATIO } };

const circlesFilter = (organizationId: string, circleIds: ReadonlyArray<string>) =>
  `orgId = ${JSON.stringify(organizationId)} AND teamId IN ${JSON.stringify(circleIds)}`;

export interface SignalQueriesOptions {
  readonly organizationId: string;
  readonly postId: string;
  readonly audienceCircleIds: ReadonlyArray<string>;
  readonly query: string;
}

export const signalQueries = ({
  organizationId,
  postId,
  audienceCircleIds,
  query,
}: SignalQueriesOptions) => {
  const shared = {
    q: query,
    limit: SIGNAL_SEARCH_LIMIT,
    showRankingScore: true,
    rankingScoreThreshold: SIGNAL_MIN_SCORE,
  };

  return [
    {
      ...shared,
      indexUid: "decisions",
      filter: circlesFilter(organizationId, audienceCircleIds),
      attributesToRetrieve: ["id"],
      ...hybrid(EMBEDDER_NAME_BY_INDEX.decisions),
    },
    {
      ...shared,
      indexUid: "posts",
      filter: `${circlesFilter(organizationId, audienceCircleIds)} AND id != ${JSON.stringify(postId)}`,
      attributesToSearchOn: POST_SEARCHED_ATTRIBUTES,
      attributesToRetrieve: ["id"],
      ...hybrid(EMBEDDER_NAME_BY_INDEX.posts),
    },
    {
      ...shared,
      indexUid: "calls",
      filter: `${callsAccessFilter({ circleIds: audienceCircleIds, orgId: organizationId })} AND kind = "turn"`,
      attributesToCrop: ["text"],
      cropLength: CALL_EXCERPT_WORDS,
      attributesToRetrieve: CALL_RETRIEVED_ATTRIBUTES,
      ...hybrid(EMBEDDER_NAME_BY_INDEX.calls),
    },
  ];
};

const scoredIds = (hits: ReadonlyArray<unknown>) =>
  HashMap.fromIterable(
    Array.filterMap(hits, (hit) =>
      Option.map(
        Schema.decodeUnknownOption(ScoredIdHit)(hit),
        ({ id, _rankingScore }) => [id, _rankingScore ?? 0] as const,
      ),
    ),
  );

const callEvidence = (hits: ReadonlyArray<unknown>, audienceCircleIds: ReadonlyArray<string>) =>
  pipe(
    Array.filterMap(hits, (hit) => Schema.decodeUnknownOption(CallHit)(hit)),
    Array.filter(({ circleIds }) =>
      Array.some(circleIds, (circleId) => Array.contains(audienceCircleIds, circleId)),
    ),
    Array.map(
      (hit): CallEvidence => ({
        callId: hit.callId,
        segmentId: hit.id,
        postId: hit.postId,
        title: hit.title,
        text: hit._formatted?.text ?? hit.text,
        speakerName: Option.fromNullable(hit.speakerName),
        speakerProbable: hit.speakerProbable,
        speakerMemberId: Option.fromNullable(hit.speakerMemberId),
        permalink: callHitPermalink(hit),
        score: hit._rankingScore ?? 0,
      }),
    ),
    Array.sort(byScore<CallEvidence>()),
  );

export interface SearchSignalsOptions {
  readonly scope: CircleScope;
  readonly postId: string;
  readonly audienceCircleIds: ReadonlyArray<string>;
  readonly query: string;
  readonly nowMs: number;
}

export const searchSignals = Effect.fn("circleChat.proactive.signals.search")(function* ({
  scope,
  postId,
  audienceCircleIds,
  query,
  nowMs,
}: SearchSignalsOptions) {
  const meilisearch = yield* MeilisearchService;

  if (!Array.isNonEmptyReadonlyArray(audienceCircleIds)) return NO_SEARCH_EVIDENCE;

  const results = yield* meilisearch
    .multiSearch<Record<string, unknown>>({
      queries: signalQueries({
        organizationId: scope.organizationId,
        postId,
        audienceCircleIds,
        query,
      }),
    })
    .pipe(
      Effect.map(({ results: found }) =>
        Array.map(Array.fromIterable(found), ({ hits }): ReadonlyArray<unknown> => hits),
      ),
      Effect.catchTag("MeilisearchError", (error) =>
        Effect.logWarning("Proactive signal search failed; looking without search", {
          teamId: scope.teamId,
          error: error._tag,
        }).pipe(Effect.as(Array.empty<ReadonlyArray<unknown>>())),
      ),
    );
  const hitsAt = (index: number) =>
    Option.getOrElse(Array.get(results, index), () => Array.empty<unknown>());
  const [decisions, conversations] = yield* Effect.all(
    [
      loadDecisionEvidence({ audienceCircleIds, scores: scoredIds(hitsAt(0)) }),
      loadConversationEvidence({ audienceCircleIds, scores: scoredIds(hitsAt(1)), nowMs }),
    ],
    { concurrency: 2 },
  );
  const calls = callEvidence(hitsAt(2), audienceCircleIds);

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.signal_decisions": decisions.length,
    "circle_chat.proactive.signal_conversations": conversations.length,
    "circle_chat.proactive.signal_calls": calls.length,
  });

  return { decisions, conversations, calls } satisfies SearchEvidence;
});
