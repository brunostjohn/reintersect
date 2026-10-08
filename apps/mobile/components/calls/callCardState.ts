import type { CallCardState, CallRecord, CallRecordParticipant } from "@/components/calls/types";
import { Array, Duration, Order, pipe } from "effect";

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

const handlesFor = (participants: readonly ParticipantOrderInput[], prefix: string) =>
  Array.map(
    participants,
    (participant, index) => [`${prefix}${index + 1}`, participant.id] as const,
  );

export const summaryHandles = (participants: readonly ParticipantOrderInput[]) => {
  const joined = joinedParticipants(participants);

  return new Map([
    ...handlesFor(
      Array.filter(joined, ({ kind }) => kind === "member"),
      "m",
    ),
    ...handlesFor(
      Array.filter(joined, ({ kind }) => kind === "guest"),
      "g",
    ),
  ]);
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
