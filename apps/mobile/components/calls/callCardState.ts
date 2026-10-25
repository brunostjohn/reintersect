import type { SummarySegmentSpeaker } from "@reintersect/calls";
import type { CallSummary } from "@/components/calls/callSummary";
import type { CallCardState, CallRecord, CallRecordParticipant } from "@/components/calls/types";
import {
  type CallSummaryHandles,
  participantIdByHandle,
  resolveSummaryHandles,
  summaryItemProbable,
} from "@reintersect/calls";
import { Array, Duration, Option, Order, pipe } from "effect";
import { citeSeq } from "@/components/calls/callSummary";

export const CALL_JOIN_WINDOW_MS = Duration.toMillis(Duration.minutes(15));

const LIVE_TOPIC_FRESH_MS = Duration.toMillis(Duration.minutes(5));

type CallStateInput = Pick<
  CallRecord,
  "status" | "scheduledFor" | "startedAt" | "presentCount" | "processingStatus" | "recapDeletedAt"
> &
  Partial<Pick<CallRecord, "participants">>;

type ParticipantOrderInput = Pick<
  CallRecordParticipant,
  "id" | "kind" | "firstJoinedAt" | "createdAt"
>;

type ParticipantHandleInput = ParticipantOrderInput &
  Pick<CallRecordParticipant, "memberId" | "personId"> & {
    readonly person?: { readonly memberId: string | null } | null | undefined;
  };

type ProbableStepParticipant = ParticipantHandleInput &
  Pick<CallRecordParticipant, "voiceResolution">;

export const nobodyJoined = (participants: readonly ParticipantOrderInput[]) =>
  joinedParticipants(participants).length === 0;

export const isInJoinWindow = (scheduledFor: number | null, nowMs: number) =>
  scheduledFor === null || nowMs >= scheduledFor - CALL_JOIN_WINDOW_MS;

const deriveEndedState = ({
  processingStatus,
  participants,
}: Pick<CallStateInput, "processingStatus" | "participants">): CallCardState => {
  const settled = processingStatus === "ready" || processingStatus === "failed";
  if (!settled && participants !== undefined && nobodyJoined(participants)) {
    return "ended_no_transcript";
  }

  switch (processingStatus) {
    case "ready":
      return "ended_summary";
    case "skipped":
      return "ended_no_transcript";
    case "failed":
      return "ended_failed";
    default:
      return "ended_working";
  }
};

export const deriveCallCardState = (call: CallStateInput, nowMs: number): CallCardState => {
  switch (call.status) {
    case "cancelled":
      return "hidden";
    case "live":
      return call.presentCount === 0 ? "live_empty" : "live";
    case "ended":
      return call.recapDeletedAt === null ? deriveEndedState(call) : "ended_recap_deleted";
    default:
      if (call.scheduledFor === null && call.startedAt === null) return "hidden";
      return isInJoinWindow(call.scheduledFor, nowMs) ? "scheduled_joinable" : "scheduled";
  }
};

const joinOrder = Order.combine(
  Order.mapInput(
    Order.number,
    (participant: ParticipantOrderInput) => participant.firstJoinedAt ?? Number.POSITIVE_INFINITY,
  ),
  Order.mapInput(Order.number, (participant: ParticipantOrderInput) => participant.createdAt),
);

export const joinedParticipants = <Participant extends ParticipantOrderInput>(
  participants: readonly Participant[],
) =>
  pipe(
    participants,
    Array.filter(
      (participant) => participant.kind !== "agent" && participant.firstJoinedAt !== null,
    ),
    Array.sort(joinOrder),
  );

const handleOptions = (
  participants: readonly ParticipantHandleInput[],
  stored: CallSummaryHandles | undefined,
) => ({
  participants: Array.map(participants, (participant) => ({
    ...participant,
    personMemberId: participant.person?.memberId ?? null,
  })),
  speakerIds: new Set<string>(),
  stored,
});

export const summaryHandles = (
  participants: readonly ParticipantHandleInput[],
  stored: CallSummaryHandles | undefined,
) => participantIdByHandle(handleOptions(participants, stored));

export const participantHandles = (
  participants: readonly ParticipantHandleInput[],
  stored: CallSummaryHandles | undefined,
) => resolveSummaryHandles(handleOptions(participants, stored));

interface ProbableStepKeysOptions {
  participants: readonly ProbableStepParticipant[];
  summary: CallSummary | null;
  segments: readonly SummarySegmentSpeaker[];
}

export const probableStepKeys = ({ participants, summary, segments }: ProbableStepKeysOptions) => {
  const handles = participantHandles(participants, summary?.handles);

  return new Set(
    Array.filterMap(summary?.nextSteps ?? [], ({ owner, cites }, index) =>
      summaryItemProbable({
        handle: owner,
        segmentSeqs: Array.filterMap(cites, citeSeq),
        handles,
        participants,
        segments,
      })
        ? Option.some(`n:${index}`)
        : Option.none(),
    ),
  );
};

export interface LiveTopicOptions {
  headline: string | null;
  headlineAt: number | null;
  nowMs: number;
}

export const liveTopic = ({ headline, headlineAt, nowMs }: LiveTopicOptions) => {
  const text = headline?.trim() ?? "";

  if (text === "" || headlineAt === null) return null;
  if (nowMs - headlineAt > LIVE_TOPIC_FRESH_MS) return null;

  return text;
};
