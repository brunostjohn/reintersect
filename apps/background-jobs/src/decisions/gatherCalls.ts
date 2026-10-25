import { CallSummarySchema, callSummaryItemText, summaryCitedSeqs } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import {
  DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH,
  DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH,
  DECISION_RESOURCE_PARTS_MAX,
  type DecisionCallReference,
  truncateText,
} from "@reintersect/decisions";
import { getCallRecapPermalink, reintersectCallRef } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashSet, Match, Option, Order, pipe, Schema } from "effect";
import { timelineOrigin } from "#memory/callTurns";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { selectDecisionCallParts } from "./callParts";
import {
  circleDecisionCall,
  DECISION_CALL_SEGMENT_SELECT,
  DECISION_CALL_SELECT,
  type DecisionCallRow,
  type DecisionCallSegment,
} from "./callTypes";

const DECISION_CALLS_MAX = 3;
const DECISION_CALL_CITED_ANCHORS_MAX = 8;
const DECISION_CALL_CITED_RADIUS = 16;
const DECISION_CALL_CITED_SEGMENTS_MAX = 1000;

const segmentOrder = Order.combine(
  Order.mapInput(Order.number, (segment: DecisionCallSegment) => segment.startMs),
  Order.mapInput(Order.number, (segment: DecisionCallSegment) => segment.seq),
);

const unavailableBeforeRead = (call: DecisionCallRow) =>
  Match.value(call.processingStatus).pipe(
    Match.whenOr("pending", "transcribing", () => "pending" as const),
    Match.when("skipped", () => "empty" as const),
    Match.when("failed", () =>
      call.processingFailure === "summary" ? null : ("provider_error" as const),
    ),
    Match.orElse(() => null),
  );

const loadSegments = Effect.fn("decision.gatherCalls.segments")(function* (
  call: DecisionCallRow,
  citedSeqs: readonly number[],
) {
  const db = yield* PrismaService;

  const where = { callId: call.id, transcriptVersion: call.transcriptVersion };
  const take = DECISION_RESOURCE_PARTS_MAX + 1;
  const first = yield* db.callTranscriptSegment.findMany({
    where,
    orderBy: [{ startMs: "asc" }, { seq: "asc" }],
    take,
    select: DECISION_CALL_SEGMENT_SELECT,
  });

  if (first.length < take) return { segments: first, partial: false };

  const anchors = pipe(
    citedSeqs,
    Array.sort(Order.number),
    Array.takeRight(DECISION_CALL_CITED_ANCHORS_MAX),
  );
  const [last, cited] = yield* Effect.all(
    [
      db.callTranscriptSegment.findMany({
        where,
        orderBy: [{ startMs: "desc" }, { seq: "desc" }],
        take,
        select: DECISION_CALL_SEGMENT_SELECT,
      }),
      anchors.length === 0
        ? Effect.succeed([])
        : db.callTranscriptSegment.findMany({
            where: {
              ...where,
              OR: anchors.map((seq) => ({
                seq: {
                  gte: Math.max(0, seq - DECISION_CALL_CITED_RADIUS),
                  lte: seq + DECISION_CALL_CITED_RADIUS,
                },
              })),
            },
            orderBy: [{ startMs: "asc" }, { seq: "asc" }],
            take: DECISION_CALL_CITED_SEGMENTS_MAX,
            select: DECISION_CALL_SEGMENT_SELECT,
          }),
    ],
    { concurrency: 2 },
  );

  return {
    segments: pipe(
      [...first, ...last, ...cited],
      Array.dedupeWith((left, right) => left.id === right.id),
      Array.sort(segmentOrder),
    ),
    partial: true,
  };
});

const summaryOnlyReason = (summary: Option.Option<unknown>) =>
  Option.isSome(summary) ? null : ("unsupported" as const);

interface ReadCallReferenceOptions {
  readonly call: DecisionCallRow;
  readonly referenceTime: string;
  readonly summaryOnly: boolean;
}

const readCallReference = Effect.fn("decision.gatherCalls.reference")(function* ({
  call,
  referenceTime,
  summaryOnly,
}: ReadCallReferenceOptions) {
  if (call.endedAt === null)
    return yield* Effect.dieMessage("An ended decision call has no end time");

  const summary = Schema.decodeUnknownOption(CallSummarySchema)(call.summary).pipe(
    Option.filter(() => call.summaryTranscriptVersion === call.transcriptVersion),
  );
  const cited = Option.match(summary, { onNone: () => [], onSome: summaryCitedSeqs });
  const source = {
    callId: call.id,
    postId: call.postId,
    teamSlug: call.team.slug,
    transcriptVersion: call.transcriptVersion,
    timelineOriginMs: timelineOrigin(call),
  };
  const unavailable = unavailableBeforeRead(call);
  const read =
    unavailable === null && !summaryOnly
      ? yield* loadSegments(call, cited)
      : { segments: [], partial: false };
  const selected = selectDecisionCallParts({
    source,
    segments: read.segments,
    cited: HashSet.fromIterable(cited),
  });
  const partial =
    summaryOnly ||
    read.partial ||
    selected.partial ||
    call.degraded ||
    (call.degradedGapMinutes ?? 0) > 0 ||
    call._count.offRecordPeriods > 0;
  const summaryContext = Option.map(summary, (value) =>
    truncateText(
      [
        value.headline,
        value.overview.text,
        ...Array.flatMap(value.topics, ({ items }) => items.map(callSummaryItemText)),
        ...value.nextSteps.map(({ text }) => text),
      ].join("\n"),
      DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH,
    ),
  );
  const readReason = summaryOnly ? summaryOnlyReason(summary) : selected.unavailableReason;
  const unavailableReason = unavailable ?? readReason;
  const reference: DecisionCallReference = {
    referenceId: reintersectCallRef(call.id),
    kind: "resource",
    provider: "reintersect",
    objectKind: "call",
    callId: call.id,
    transcriptVersion: call.transcriptVersion,
    startedAt: call.startedAt?.toISOString() ?? null,
    endedAt: call.endedAt.toISOString(),
    summaryContext: Option.getOrNull(summaryContext),
    label: truncateText(
      call.title?.trim() || m.calls_recap_call_title_fallback({ noun: "call" }),
      DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH,
    ),
    emoji: null,
    identifier: `call:${call.id}`,
    url: getCallRecapPermalink({ origin: appUrl, ...source }),
    contextLabel: m.calls_recap_call_title_fallback({ noun: "call" }),
    state: call.processingStatus,
    linkedToPost: true,
    parts: selected.parts,
    coverage: partial ? "partial" : "complete",
    omittedKinds: partial ? ["transcript"] : [],
    capturedAt: referenceTime,
    unavailableReason,
  };

  return reference;
});

export interface LoadDecisionCallReferencesOptions {
  readonly connectedCircle: boolean;
  readonly organizationId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly requestedByMemberId: string;
  readonly referenceTime: string;
}

export const loadDecisionCallReferences = Effect.fn("decision.gatherCalls")(function* ({
  connectedCircle,
  organizationId,
  postId,
  teamId,
  requestedByMemberId,
  referenceTime,
}: LoadDecisionCallReferencesOptions) {
  const db = yield* PrismaService;

  const resolver = yield* db.member.findFirst({
    where: { id: requestedByMemberId, organizationId, deactivated: false },
    select: { userId: true },
  });

  if (resolver === null)
    return { references: Array.empty<DecisionCallReference>(), omitted: false };

  const calls = yield* db.call
    .findMany({
      where: {
        organizationId,
        postId,
        teamId,
        status: "ended",
        endedAt: { lte: new Date(referenceTime) },
        recapDeletedAt: null,
        team: activeCircleWhere({
          memberId: requestedByMemberId,
          orgId: organizationId,
          userId: resolver.userId,
        }),
      },
      orderBy: [{ endedAt: "desc" }, { id: "desc" }],
      take: DECISION_CALLS_MAX + 1,
      select: DECISION_CALL_SELECT,
    })
    .pipe(Effect.map(Array.filterMap(circleDecisionCall)));
  const references = yield* Effect.forEach(
    Array.take(calls, DECISION_CALLS_MAX),
    (call) => readCallReference({ call, referenceTime, summaryOnly: connectedCircle }),
    { concurrency: 2 },
  );

  yield* Effect.annotateCurrentSpan({
    "decision.gather.call_summary_only": connectedCircle,
    "decision.gather.call_count": references.length,
    "decision.gather.calls_omitted": calls.length > DECISION_CALLS_MAX,
  });

  return { references, omitted: calls.length > DECISION_CALLS_MAX };
});
