import type { DecisionCallReference, DecisionCallResourcePart } from "@reintersect/decisions";
import type { DecisionCallPartsSource, DecisionCallSegment } from "#decisions/callTypes";
import { groupTranscriptSegments } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import {
  DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH,
  DECISION_RESOURCE_MATERIAL_MAX_LENGTH,
  DECISION_RESOURCE_PARTS_MAX,
  truncateText,
} from "@reintersect/decisions";
import { displayNameForParticipant, externalSpeakerName } from "@reintersect/effect/calls";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { ProvenanceCallMetadataSchema } from "@reintersect/tiptap/isomorphic";
import { isProbableResolution } from "@reintersect/voice";
import { Array, HashSet, Match, Option, Order, pipe, Schema } from "effect";

const CALL_REFERENCE_METADATA_RESERVE = 128;

const segmentOrder = Order.combine(
  Order.mapInput(Order.number, (segment: DecisionCallSegment) => segment.startMs),
  Order.mapInput(Order.number, (segment: DecisionCallSegment) => segment.seq),
);

const guestNameOf = ({ participant }: DecisionCallSegment) =>
  participant.guestName?.trim() || m.calls_recap_guest_fallback_name();

const authorForSegment = (segment: DecisionCallSegment) =>
  Match.value(segment.participant.kind).pipe(
    Match.when("member", () => userDisplayName(segment.participant.member?.user, "") || null),
    Match.when("guest", () => guestNameOf(segment)),
    Match.when("external", () =>
      externalSpeakerName({
        name: guestNameOf(segment),
        workspaceName: segment.participant.actor?.externalWorkspaceName ?? null,
      }),
    ),
    Match.when("agent", () => null),
    Match.when("voice", () => displayNameForParticipant(segment.participant)),
    Match.exhaustive,
  );

const provenanceSpeakerKind = ({ participant }: DecisionCallSegment) =>
  Match.value(participant.kind).pipe(
    Match.withReturnType<"member" | "guest" | "agent">(),
    Match.whenOr("member", "guest", "agent", (kind) => kind),
    Match.when("external", () => "guest" as const),
    Match.when("voice", () => (participant.memberId === null ? "guest" : "member")),
    Match.exhaustive,
  );

const metadataForSegment = (source: DecisionCallPartsSource, segment: DecisionCallSegment) => ({
  callId: source.callId,
  transcriptVersion: source.transcriptVersion,
  segmentId: segment.id,
  seq: segment.seq,
  participantId: segment.participantId,
  speakerKind: provenanceSpeakerKind(segment),
  startMs: segment.startMs,
  endMs: segment.endMs,
});

const partForSegment = (
  source: DecisionCallPartsSource,
  segment: DecisionCallSegment,
): DecisionCallResourcePart => {
  const speakerKind = provenanceSpeakerKind(segment);
  const originMs = source.timelineOriginMs + segment.startMs;
  const createdAtDate = new Date(originMs);
  const createdAt = Number.isNaN(createdAtDate.getTime()) ? null : createdAtDate.toISOString();
  const author = authorForSegment(segment);

  return {
    partId: segment.id,
    kind: "transcript",
    author:
      author === null
        ? null
        : truncateText(author, DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH),
    bot: speakerKind === "agent",
    url: getCallRecapPermalink({
      origin: appUrl,
      callId: source.callId,
      postId: source.postId,
      teamSlug: source.teamSlug,
      segment: segment.seq,
      transcriptVersion: source.transcriptVersion,
      pane: "transcript",
      source: "citation",
    }),
    text: segment.text,
    truncated: false,
    createdAt,
    call: metadataForSegment(source, segment),
    probable: isProbableResolution(segment.participant.voiceResolution),
  };
};

export interface SelectDecisionCallPartsOptions {
  readonly source: DecisionCallPartsSource;
  readonly segments: readonly DecisionCallSegment[];
  readonly cited: HashSet.HashSet<number>;
}

export const selectDecisionCallParts = ({
  source,
  segments,
  cited,
}: SelectDecisionCallPartsOptions) => {
  const contentSegments = Array.filter(segments, ({ text }) => text.trim().length > 0);
  const sortedSegments = Array.sort(
    Array.filter(contentSegments, (segment) =>
      Schema.is(ProvenanceCallMetadataSchema)(metadataForSegment(source, segment)),
    ),
    segmentOrder,
  );
  const turns = groupTranscriptSegments(sortedSegments);
  const turnIndexes = turns.map((_, index) => index);
  const finalTurnIndexes = Array.reverse(Array.takeRight(turnIndexes, 6));
  const citedIndexes = Array.filterMap(turns, (turn, index) =>
    turn.segments.some((segment) => HashSet.has(cited, segment.seq))
      ? Option.some(index)
      : Option.none(),
  );
  const citedNewestFirst = Array.reverse(Array.sort(citedIndexes, Order.number));
  const neighborIndexes = Array.filter(
    Array.dedupe(Array.flatMap(citedIndexes, (index) => [index - 1, index + 1])),
    (index) => index >= 0 && index < turns.length,
  );
  const priorities = Array.dedupe([
    ...finalTurnIndexes,
    ...citedNewestFirst,
    ...Array.reverse(Array.sort(neighborIndexes, Order.number)),
    ...turnIndexes,
  ]);
  const initialSelection: CallPartSelection = {
    selectedIds: HashSet.empty<string>(),
    textLength: 0,
    partCount: 0,
  };
  const selection = Array.reduce(priorities, initialSelection, (current, index) => {
    const turn = turns[index];
    if (turn === undefined) return current;

    const turnTextLength = Array.reduce(
      turn.segments,
      0,
      (length, segment) => length + segment.text.length,
    );
    const fitsWholeTurn =
      current.textLength + turnTextLength <= DECISION_RESOURCE_MATERIAL_MAX_LENGTH &&
      current.partCount + turn.segments.length <= DECISION_RESOURCE_PARTS_MAX;

    if (fitsWholeTurn) {
      return Array.reduce(turn.segments, current, addCallPartSegment);
    }

    if (index === turns.length - 1) {
      return Array.reduce(Array.reverse(turn.segments), current, (state, segment) =>
        state.textLength + segment.text.length <= DECISION_RESOURCE_MATERIAL_MAX_LENGTH &&
        state.partCount < DECISION_RESOURCE_PARTS_MAX
          ? addCallPartSegment(state, segment)
          : state,
      );
    }

    return current;
  });

  const parts = Array.map(
    Array.filter(sortedSegments, (segment) => HashSet.has(selection.selectedIds, segment.id)),
    (segment) => partForSegment(source, segment),
  );
  const unavailableReason = Match.value({
    content: contentSegments.length,
    valid: sortedSegments.length,
    selected: parts.length,
  }).pipe(
    Match.when({ content: 0 }, () => "empty" as const),
    Match.when({ valid: 0 }, () => "provider_error" as const),
    Match.when({ selected: 0 }, () => "budget" as const),
    Match.orElse(() => null),
  );

  return { parts, partial: parts.length < contentSegments.length, unavailableReason };
};

interface CallPartSelection {
  readonly selectedIds: HashSet.HashSet<string>;
  readonly textLength: number;
  readonly partCount: number;
}

const addCallPartSegment = (selection: CallPartSelection, segment: DecisionCallSegment) => ({
  selectedIds: HashSet.add(selection.selectedIds, segment.id),
  textLength: selection.textLength + segment.text.length,
  partCount: selection.partCount + 1,
});

const timestampOf = (part: DecisionCallResourcePart, reference: DecisionCallReference) => {
  const partTimestamp = part.createdAt === null ? Number.NaN : Date.parse(part.createdAt);

  return Number.isNaN(partTimestamp) ? Date.parse(reference.endedAt) : partTimestamp;
};

interface IndexedCallPart {
  readonly referenceIndex: number;
  readonly part: DecisionCallResourcePart;
  readonly timestamp: number;
}

const indexedCallPartOrder = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (item: IndexedCallPart) => item.timestamp),
  Order.combine(
    Order.mapInput(Order.reverse(Order.number), (item: IndexedCallPart) => item.part.call.startMs),
    Order.combine(
      Order.mapInput(Order.reverse(Order.number), (item: IndexedCallPart) => item.part.call.seq),
      Order.mapInput(Order.number, (item: IndexedCallPart) => item.referenceIndex),
    ),
  ),
);

export interface BudgetDecisionCallReferencesOptions {
  readonly references: readonly DecisionCallReference[];
  readonly room: number;
}

export const budgetDecisionCallReferences = ({
  references,
  room,
}: BudgetDecisionCallReferencesOptions) => {
  const materialRoom = Math.max(0, room) - references.length * CALL_REFERENCE_METADATA_RESERVE;
  const newestFirst = pipe(
    references,
    Array.flatMap((reference, referenceIndex) =>
      Array.map(reference.parts, (part) => ({
        referenceIndex,
        part,
        timestamp: timestampOf(part, reference),
      })),
    ),
    Array.sort(indexedCallPartOrder),
  );
  const initialBudget: CallPartBudget = {
    remaining: materialRoom,
    used: 0,
    selectedPartIdsByReference: Array.map(references, () => HashSet.empty<string>()),
  };
  const budget = Array.reduce(newestFirst, initialBudget, (current, { referenceIndex, part }) => {
    const cost = JSON.stringify(part).length + 1;

    if (cost <= current.remaining) {
      return {
        remaining: current.remaining - cost,
        used: current.used + cost,
        selectedPartIdsByReference: Array.map(
          current.selectedPartIdsByReference,
          (selectedIds, index) =>
            index === referenceIndex ? HashSet.add(selectedIds, part.partId) : selectedIds,
        ),
      };
    }

    return current;
  });

  const budgetedReferences = Array.map(references, (reference, referenceIndex) => {
    const selectedIds =
      budget.selectedPartIdsByReference[referenceIndex] ?? HashSet.empty<string>();
    const kept = Array.filter(reference.parts, (part) => HashSet.has(selectedIds, part.partId));
    const omitted = kept.length < reference.parts.length;

    return {
      ...reference,
      parts: kept,
      coverage: omitted ? ("partial" as const) : reference.coverage,
      omittedKinds: omitted
        ? Array.dedupe([...reference.omittedKinds, "transcript" as const])
        : reference.omittedKinds,
      unavailableReason:
        omitted && kept.length === 0 && reference.unavailableReason === null
          ? ("budget" as const)
          : reference.unavailableReason,
    };
  });

  return { references: budgetedReferences, used: budget.used };
};

interface CallPartBudget {
  readonly remaining: number;
  readonly used: number;
  readonly selectedPartIdsByReference: readonly HashSet.HashSet<string>[];
}
