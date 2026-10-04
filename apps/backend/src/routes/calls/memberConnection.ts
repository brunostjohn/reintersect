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

export interface ConfirmRoomConnectionOptions {
  readonly call: { readonly id: string; readonly roomName: string };
  readonly identity: string;
  readonly participantSid: string;
  readonly displayName: string;
}

export const confirmRoomConnection = Effect.fn("calls.confirmRoomConnection")(function* ({
  call,
  identity,
  participantSid,
  displayName,
}: ConfirmRoomConnectionOptions) {
  const liveKit = yield* LiveKit;

  const nowMs = yield* Clock.currentTimeMillis;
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
    applySessionJoined({ callId: call.id, participantSid, identity, displayName, nowMs }),
    () => connected,
  );

  return {};
});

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
  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  return yield* confirmRoomConnection({
    call,
    identity: memberIdentity(auth.member.id),
    participantSid,
    displayName: userDisplayName(auth.user),
  });
});
