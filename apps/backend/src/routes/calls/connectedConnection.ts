import type { Paid } from "#middleware/index";
import { externalIdentity } from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { findConnectedCallerActor, loadConnectedCall } from "./connectedAccess";
import { confirmRoomConnection } from "./memberConnection";

export interface ConfirmPeerConnectionOptions {
  readonly mirrorId: string;
  readonly participantSid: string;
  readonly auth: Pick<Paid, "member" | "org" | "user">;
}

export const confirmPeerConnection = Effect.fn("calls.confirmPeerConnection")(function* ({
  mirrorId,
  participantSid,
  auth,
}: ConfirmPeerConnectionOptions) {
  const { call, callerPeer } = yield* loadConnectedCall({ mirrorId, auth });
  const actor = yield* findConnectedCallerActor({
    callerPeerId: callerPeer.id,
    memberId: auth.member.id,
  });

  return yield* Option.match(actor, {
    onNone: () => Effect.succeed({}),
    onSome: ({ id }) =>
      confirmRoomConnection({
        call,
        identity: externalIdentity(id),
        participantSid,
        displayName: userDisplayName(auth.user),
      }),
  });
});
