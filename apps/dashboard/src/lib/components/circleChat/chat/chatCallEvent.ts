import type { ChatCallState, ChatSystemEvent } from "$lib/components/circleChat/types";

export type ChatCallEvent = Extract<ChatSystemEvent, { kind: "call" }>;

export type ChatCallEventState =
  | "scheduled"
  | "cancelled"
  | "ringing"
  | "live"
  | "ended"
  | "missed"
  | "declined"
  | "recap";

const SECONDS_PER_MINUTE = 60;

const startedState = (call: ChatCallState | null): ChatCallEventState => {
  if (call === null || call.status === "scheduled") return "ringing";
  if (call.status === "live") return "live";

  return "ended";
};

const plannedState = (call: ChatCallState | null): ChatCallEventState => {
  if (call === null || call.status === "scheduled") return "scheduled";
  if (call.status === "cancelled") return "cancelled";
  if (call.status === "live") return "live";

  return "ended";
};

interface CallEventViewer {
  readonly caller: boolean;
}

export const callEventState = (
  { phase, call }: ChatCallEvent,
  { caller }: CallEventViewer,
): ChatCallEventState => {
  if (phase === "recap") return "recap";
  if (call?.ringOutcome === "declined") return caller ? "missed" : "declined";
  if (phase === "missed") return "missed";
  if (phase === "ended") return "ended";
  if (phase === "scheduled") return plannedState(call);

  return startedState(call);
};

export const callMinutes = (call: ChatCallState | null) =>
  call === null || call.durationSeconds === null
    ? null
    : Math.max(1, Math.round(call.durationSeconds / SECONDS_PER_MINUTE));
