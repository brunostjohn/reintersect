import type { LiveCallAnalytics, LiveCallEvent } from "@/components/calls/stage/types";
import { captureMobileEvent } from "@/lib/analytics";

export const trackLiveCallEvent = (
  { callId, participantKind }: LiveCallAnalytics,
  event: LiveCallEvent,
) => {
  switch (event.type) {
    case "left":
      captureMobileEvent("call_left", {
        call_id: callId,
        participant_kind: participantKind,
        duration_seconds: Math.round(event.durationMs / 1000),
        left_via: event.via,
      });
      return;
    case "reconnectFinished":
      captureMobileEvent("call_reconnect_finished", {
        call_id: callId,
        outcome: event.outcome,
        duration_ms: event.durationMs,
      });
      return;
    case "joined":
    case "deviceError":
      return;
  }
};

export const trackJoinFailed = (
  { callId, participantKind }: LiveCallAnalytics,
  reason: "token" | "connect" | "network",
) =>
  captureMobileEvent("call_join_failed", {
    call_id: callId,
    participant_kind: participantKind,
    reason,
  });
