import { Array, Order, pipe } from "effect";

export const CALL_JOIN_WINDOW_MS = 15 * 60_000;

export type CallCardState =
  | "live"
  | "live_empty"
  | "scheduled"
  | "scheduled_joinable"
  | "ended_working"
  | "ended_summary"
  | "ended_no_transcript"
  | "ended_failed"
  | "ended_recap_deleted"
  | "hidden";

export interface CallStateInput {
  status: "scheduled" | "live" | "ended" | "cancelled";
  scheduledFor: number | null;
  startedAt: number | null;
  presentCount: number;
  processingStatus: "pending" | "transcribing" | "summarizing" | "ready" | "skipped" | "failed";
  recapDeletedAt: number | null;
}

export interface CallParticipantInput {
  id: string;
  kind: "member" | "guest" | "agent" | "external";
  firstJoinedAt: number | null;
  createdAt: number;
}

export const isInJoinWindow = (scheduledFor: number | null, nowMs: number) =>
  scheduledFor === null || nowMs >= scheduledFor - CALL_JOIN_WINDOW_MS;

const deriveEndedState = (processingStatus: CallStateInput["processingStatus"]) => {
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
      return call.recapDeletedAt === null
        ? deriveEndedState(call.processingStatus)
        : "ended_recap_deleted";
    case "scheduled":
      if (call.scheduledFor === null && call.startedAt === null) return "hidden";
      return isInJoinWindow(call.scheduledFor, nowMs) ? "scheduled_joinable" : "scheduled";
  }
};

const joinOrder = Order.combine(
  Order.mapInput(
    Order.number,
    (participant: CallParticipantInput) => participant.firstJoinedAt ?? Number.POSITIVE_INFINITY,
  ),
  Order.mapInput(Order.number, (participant: CallParticipantInput) => participant.createdAt),
);

export const joinedParticipants = <Participant extends CallParticipantInput>(
  participants: readonly Participant[],
) =>
  pipe(
    participants,
    Array.filter(
      (participant) => participant.kind !== "agent" && participant.firstJoinedAt !== null,
    ),
    Array.sort(joinOrder),
  );

const handlesFor = (participants: readonly CallParticipantInput[], prefix: string) =>
  Array.map(
    participants,
    (participant, index) => [participant.id, `${prefix}${index + 1}`] as const,
  );

export const summaryHandles = (participants: readonly CallParticipantInput[]) => {
  const joined = joinedParticipants(participants);

  return new Map(
    Array.map(
      [
        ...handlesFor(
          Array.filter(joined, ({ kind }) => kind === "member"),
          "m",
        ),
        ...handlesFor(
          Array.filter(joined, ({ kind }) => kind === "guest" || kind === "external"),
          "g",
        ),
      ],
      ([participantId, handle]) => [handle, participantId] as const,
    ),
  );
};
