import type { PrismaService } from "@reintersect/database";
import type { CallSummaryDocumentKind } from "@reintersect/effect/types";
import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type {
  ReintersectCallSearchResult,
  ReintersectSearchCircle,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import { probablyNamed } from "@reintersect/effect/calls";
import { callHitPermalink } from "@reintersect/effect/services";
import { CallsIndexDocumentKindSchema } from "@reintersect/effect/types";
import { Array, Effect, HashMap, Option, pipe, Record, Schema, String, Tuple } from "effect";
import { INDEXABLE_CALL_WHERE } from "#jobs/meilisearch/callTranscriptDocuments";
import { byId, circleContext, excerpt } from "#services/reintersectSearch/format";

const CALLS_INDEX = "calls";

const CALL_MOMENTS_PER_RESULT = 3;

const SUMMARY_KIND_LABELS: Record<CallSummaryDocumentKind, string> = {
  overview: "Summary",
  nextStep: "Next step",
  point: "Note",
  agreement: "Agreed",
  question: "Question",
  figure: "Figure",
  claim: "Claim",
  concern: "Concern",
  idea: "Idea",
  lesson: "Lesson",
  update: "Update",
  quote: "Quote",
};

const CHAT_LABEL = "Chat";

export const callIdOfHit = (hit: IndexedSearchHit) =>
  hit._federation.indexUid === CALLS_INDEX ? Option.fromNullable(hit.callId) : Option.none();

const isCallLevel = (hit: IndexedSearchHit) => hit.kind === "call";

const sameCall = (left: IndexedSearchHit, right: IndexedSearchHit) =>
  Option.exists(callIdOfHit(left), (id) => Option.contains(callIdOfHit(right), id));

export const collapseCallHits = (hits: ReadonlyArray<IndexedSearchHit>) =>
  Array.dedupeWith(hits, sameCall);

const hitExcerpt = (hit: IndexedSearchHit) =>
  excerpt(hit._formatted?.text, hit._formatted?.summary, hit.text, hit.summary);

const momentLabel = (hit: IndexedSearchHit) =>
  pipe(
    Option.map(Option.fromNullable(hit.summaryKind), (kind) => SUMMARY_KIND_LABELS[kind]),
    Option.orElse(() => Option.liftPredicate(CHAT_LABEL, () => hit.kind === "chat")),
    Option.orElse(() => Option.liftPredicate(SUMMARY_KIND_LABELS.overview, () => isCallLevel(hit))),
  );

const momentLine = (hit: IndexedSearchHit) => {
  const cite = Option.match(Option.fromNullable(hit.segmentSeq), {
    onNone: () => "",
    onSome: (seq) => `[s${seq}] `,
  });
  const speaker = pipe(
    Option.liftPredicate(hit.speakerName?.trim() ?? "", String.isNonEmpty),
    Option.map((name) => probablyNamed(name, hit.speakerProbable === true)),
  );
  const heading = pipe([momentLabel(hit), speaker], Array.getSomes, Array.join(", "));

  return String.isEmpty(heading)
    ? `${cite}${hitExcerpt(hit)}`
    : `${cite}${heading}: ${hitExcerpt(hit)}`;
};

const callMoments = (hits: ReadonlyArray<IndexedSearchHit>) =>
  pipe(
    Array.filterMap(hits, (hit) => Option.map(callIdOfHit(hit), (callId) => ({ callId, hit }))),
    Array.groupBy(({ callId }) => callId),
    Record.map((group) => {
      const callHits = Array.map(group, ({ hit }) => hit);
      const momentHits = Array.filter(callHits, (hit) => !isCallLevel(hit));

      return Array.take(
        Array.isNonEmptyReadonlyArray(momentHits) ? momentHits : callHits,
        CALL_MOMENTS_PER_RESULT,
      );
    }),
  );

interface CallResultOptions {
  readonly call: {
    readonly createdAt: Date;
    readonly id: string;
    readonly postId: string;
    readonly startedAt: Date | null;
  };
  readonly circle: ReintersectSearchCircle;
  readonly moments: ReadonlyArray<IndexedSearchHit>;
}

const decodeCallKind = Schema.decodeUnknownOption(CallsIndexDocumentKindSchema);

const callResult = ({ call, circle, moments }: CallResultOptions) => {
  const lead = Array.head(moments);
  const segmentSeq = Option.flatMapNullable(lead, (hit) => hit.segmentSeq);

  return {
    kind: "call" as const,
    circle: circleContext(circle),
    conversationId: call.postId,
    excerpt: Array.map(moments, momentLine).join("\n"),
    heldAt: call.startedAt ?? call.createdAt,
    id: call.id,
    ...Option.match(segmentSeq, {
      onNone: () => ({}),
      onSome: (seq) => ({ segmentSeq: seq }),
    }),
    title: excerpt(...Array.map(moments, (hit) => hit.title), "Untitled call"),
    url: callHitPermalink({
      callId: call.id,
      kind: Option.getOrElse(
        Option.flatMap(lead, (hit) => decodeCallKind(hit.kind)),
        () => "call" as const,
      ),
      messageId: Option.getOrNull(Option.flatMapNullable(lead, (hit) => hit.messageId)),
      postId: call.postId,
      segmentSeq: Option.getOrNull(segmentSeq),
      teamSlug: circle.slug,
    }),
  } satisfies ReintersectCallSearchResult;
};

interface HydrateCallsOptions {
  readonly circles: ReadonlyArray<ReintersectSearchCircle>;
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

export const makeCallResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateCalls")(function* ({
    circles,
    hits,
    subject,
  }: HydrateCallsOptions) {
    const momentsByCall = callMoments(hits);

    if (Record.isEmptyRecord(momentsByCall)) {
      return HashMap.empty<string, ReintersectCallSearchResult>();
    }

    const calls = yield* db.call.findMany({
      where: {
        ...INDEXABLE_CALL_WHERE,
        id: { in: Record.keys(momentsByCall) },
        organizationId: subject.orgId,
        teamId: { in: Array.map(circles, ({ id }) => id) },
      },
      select: { id: true, postId: true, teamId: true, startedAt: true, createdAt: true },
    });
    const circlesById = byId(circles);

    return HashMap.fromIterable(
      Array.filterMap(calls, ({ teamId, postId, ...call }) =>
        Option.all({
          circle: Option.flatMap(Option.fromNullable(teamId), (id) => HashMap.get(circlesById, id)),
          postId: Option.fromNullable(postId),
          moments: Record.get(momentsByCall, call.id),
        }).pipe(
          Option.map(({ circle, postId: circlePostId, moments }) =>
            Tuple.make(
              call.id,
              callResult({ call: { ...call, postId: circlePostId }, circle, moments }),
            ),
          ),
        ),
      ),
    );
  });
