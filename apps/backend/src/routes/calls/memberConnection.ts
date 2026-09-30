import type { Paid } from "#middleware/index";
import { applySessionJoined, loadCallForMember, memberIdentity } from "@reintersect/effect/calls";
import {
  LIVEKIT_NOT_FOUND_CODE,
  LiveKit,
  type LiveKitParticipant,
} from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Clock, Effect } from "effect";

type CallMemberAuth = Pick<Paid, "member" | "org" | "user">;

export interface ConfirmMemberConnectionOptions {
  readonly callId: string;
  readonly participantSid: string;
  readonly auth: CallMemberAuth;
}

export const confirmMemberConnection = Effect.fn("calls.confirmMemberConnection")(function* ({
  callId,
  participantSid,
  auth,
}: ConfirmMemberConnectionOptions) {
  const liveKit = yield* LiveKit;

  const nowMs = yield* Clock.currentTimeMillis;
  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });
  const identity = memberIdentity(auth.member.id);
  const participants = yield* liveKit.listParticipants(call.roomName).pipe(
    Effect.catchIf(
      (error) => error.code === LIVEKIT_NOT_FOUND_CODE,
      () => Effect.succeed<ReadonlyArray<LiveKitParticipant>>([]),
    ),
  );
  const connected = Array.some(
    participants,
    (participant) => participant.identity === identity && participant.sid === participantSid,
  );

  yield* Effect.annotateCurrentSpan("call.connection_confirmed", connected);
  yield* Effect.when(
    applySessionJoined({
      callId,
      participantSid,
      identity,
      displayName: userDisplayName(auth.user),
      nowMs,
    }),
    () => connected,
  );

  return {};
});
