import type { Hit } from "meilisearch";
import type { CirclesById } from "./hitAdapters";
import type { CallMomentMatch, SearchResult } from "./types";
import { m } from "@reintersect/copy/messages";
import { CallSummaryDocumentKindSchema, callMirrorIdOfDocument } from "@reintersect/effect/types";
import { Array, Match, Option, Schema } from "effect";
import { matchTokens, pickMatchedField } from "./snippet";
import { resultKey } from "./types";

const MeiliCallDocument = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literal("call", "summary", "turn", "chat"),
  callId: Schema.String,
  postId: Schema.String,
  teamSlug: Schema.String,
  title: Schema.String,
  text: Schema.String,
  createdAt: Schema.Number,
  speakerName: Schema.NullOr(Schema.String),
  speakerProbable: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  summaryKind: Schema.NullOr(CallSummaryDocumentKindSchema),
  segmentSeq: Schema.NullOr(Schema.Number),
  messageId: Schema.NullOr(Schema.String),
});

const CALL_SNIPPET_FIELDS = ["text"] as const;

const circleNameOf = (circles: CirclesById | undefined, slug: string) =>
  Array.findFirst(circles?.values() ?? [], (circle) => circle.slug === slug).pipe(
    Option.map((circle) => circle.name),
    Option.getOrNull,
  );

const matchedTokensOf = (hit: Hit) => {
  const matched = pickMatchedField(hit, CALL_SNIPPET_FIELDS);

  return matched ? matchTokens(matched.text, matched.matches) : [];
};

export const toCallHit = (hit: Hit, circles: CirclesById | undefined) =>
  Schema.decodeUnknownOption(MeiliCallDocument)(hit).pipe(
    Option.flatMap((document) => {
      const snippet = matchedTokensOf(hit);
      const speaker = Option.getOrNull(
        Option.map(Option.fromNullable(document.speakerName), (name) =>
          document.speakerProbable ? m.calls_recap_voice_probably({ name }) : name,
        ),
      );
      const placed = {
        postId: document.postId,
        circleSlug: document.teamSlug,
        circleName: circleNameOf(circles, document.teamSlug),
        meiliScore: hit._federation?.weightedRankingScore ?? hit._rankingScore,
      };
      const momentResult = (moment: CallMomentMatch): SearchResult => ({
        ...placed,
        key: resultKey("callTurn", document.id),
        kind: "callTurn",
        id: document.id,
        title: document.text,
        context: document.title,
        callId: document.callId,
        callTitle: document.title,
        moment,
        saidAt: document.createdAt,
        snippet: snippet.length > 0 ? snippet : [{ text: document.text, highlighted: false }],
      });

      return Match.value(document.kind).pipe(
        Match.when(
          "call",
          (): Option.Option<SearchResult> =>
            Option.some({
              ...placed,
              key: resultKey("call", document.callId),
              kind: "call",
              id: document.callId,
              title: document.title || m.palette_call_label(),
              context: placed.circleName ?? "",
              startedAt: document.createdAt,
              mirrored: Option.isSome(callMirrorIdOfDocument(document.id)),
              snippet: snippet.length > 0 ? snippet : undefined,
            }),
        ),
        Match.when("turn", () =>
          Option.map(Option.fromNullable(document.segmentSeq), (seq) =>
            momentResult({ part: "turn", seq, speaker }),
          ),
        ),
        Match.when("chat", () =>
          Option.map(Option.fromNullable(document.messageId), (messageId) =>
            momentResult({ part: "chat", messageId, author: speaker }),
          ),
        ),
        Match.when("summary", () =>
          Option.map(Option.fromNullable(document.summaryKind), (summaryKind) =>
            momentResult({ part: "summary", seq: document.segmentSeq, summaryKind }),
          ),
        ),
        Match.exhaustive,
      );
    }),
  );
