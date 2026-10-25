import type { CallEndReason } from "@reintersect/database/generatedClient";
import type { LiveCallOutcome, ReconcilableCall } from "./types";
import {
  CALL_MAX_DURATION_MS,
  CALL_WIND_DOWN_MS,
  markCallEnded,
  parseCallIdentity,
  reconcileSessions,
} from "@reintersect/effect/calls";
import {
  LIVEKIT_NOT_FOUND_CODE,
  LiveKit,
  type LiveKitParticipant,
} from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { ensureListener } from "./listener";

const isPerson = ({ identity }: LiveKitParticipant) =>
  Option.exists(parseCallIdentity(identity), ({ kind }) => kind !== "agent" && kind !== "voice");

const listRoomParticipants = Effect.fn("calls.reconcile.listRoomParticipants")(function* (
  room: string,
) {
  const liveKit = yield* LiveKit;

  return yield* liveKit.listParticipants(room).pipe(
    Effect.catchIf(
      (error) => error.code === LIVEKIT_NOT_FOUND_CODE,
      () => Effect.succeed<ReadonlyArray<LiveKitParticipant>>([]),
    ),
    Effect.map(Option.some),
    Effect.catchTag("LiveKitError", (error) =>
      Effect.logWarning("Could not list call room participants", { room, code: error.code }).pipe(
        Effect.as(Option.none<ReadonlyArray<LiveKitParticipant>>()),
      ),
    ),
  );
});

const roomIsGone = Effect.fn("calls.reconcile.roomIsGone")(function* (room: string) {
  const liveKit = yield* LiveKit;

  return yield* liveKit.listRooms([room]).pipe(
    Effect.map((rooms) => !Array.some(rooms, ({ name }) => name === room)),
    Effect.catchTag("LiveKitError", (error) =>
      Effect.logWarning("Could not look up a call room", { room, code: error.code }).pipe(
        Effect.as(false),
      ),
    ),
  );
});

interface EndReasonOptions {
  readonly call: ReconcilableCall;
  readonly participants: ReadonlyArray<LiveKitParticipant>;
  readonly presentMemberCount: number;
  readonly nowMs: number;
}

const endReason = Effect.fn("calls.reconcile.endReason")(function* ({
  call,
  participants,
  presentMemberCount,
  nowMs,
}: EndReasonOptions) {
  const startedAtMs = call.startedAt?.getTime() ?? nowMs;
  const windDownAnchorMs = (call.lastMemberLeftAt ?? call.startedAt)?.getTime() ?? nowMs;

  if (startedAtMs + CALL_MAX_DURATION_MS < nowMs) return Option.some<CallEndReason>("maxDuration");
  if (presentMemberCount > 0) return Option.none<CallEndReason>();
  if (windDownAnchorMs + CALL_WIND_DOWN_MS >= nowMs) return Option.none<CallEndReason>();

  const onlyAgentsLeft =
    Array.isNonEmptyReadonlyArray(participants) && !Array.some(participants, isPerson);

  if (onlyAgentsLeft) return Option.some<CallEndReason>("roomFinished");

  const gone = yield* roomIsGone(call.roomName);

  return gone ? Option.some<CallEndReason>("roomFinished") : Option.none<CallEndReason>();
});

export interface ReconcileLiveCallOptions {
  readonly call: ReconcilableCall;
  readonly nowMs: number;
}

export const reconcileLiveCall = Effect.fn("calls.reconcile.liveCall")(function* ({
  call,
  nowMs,
}: ReconcileLiveCallOptions) {
  yield* Effect.annotateCurrentSpan("call.id", call.id);

  const participants = yield* listRoomParticipants(call.roomName);

  if (Option.isNone(participants)) return "skipped" satisfies LiveCallOutcome;

  const presence = yield* reconcileSessions({
    callId: call.id,
    liveParticipants: participants.value,
    nowMs,
  });
  const reason = yield* endReason({
    call,
    participants: participants.value,
    presentMemberCount: presence.presentMemberCount,
    nowMs,
  });

  if (Option.isSome(reason)) {
    yield* markCallEnded({ callId: call.id, reason: reason.value, endedById: null, nowMs });

    return "ended" satisfies LiveCallOutcome;
  }

  yield* ensureListener({
    call,
    peoplePresent: Array.some(participants.value, isPerson),
    nowMs,
  }).pipe(
    Effect.catchAllCause((cause) => Effect.logWarning("Could not ensure a call listener", cause)),
  );

  return "live" satisfies LiveCallOutcome;
});
