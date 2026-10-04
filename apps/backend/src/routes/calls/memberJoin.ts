import type { Paid } from "#middleware/index";
import {
  CallSideEffects,
  ensureCallRoom,
  ensureParticipant,
  loadCallForMember,
  markCallLive,
  memberIdentity,
  mintMemberJoin,
} from "@reintersect/effect/calls";
import { CallAccessDeniedError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Clock, Effect, Option } from "effect";

export interface JoinCallAsMemberOptions {
  readonly callId: string;
  readonly auth: Pick<Paid, "member" | "org" | "user" | "session">;
}

export const joinCallAsMember = Effect.fn("calls.joinCallAsMember")(function* ({
  callId,
  auth,
}: JoinCallAsMemberOptions) {
  const analytics = yield* AnalyticsService;
  const sideEffects = yield* CallSideEffects;

  const nowMs = yield* Clock.currentTimeMillis;
  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  yield* assertCircleWritableViaPrisma(call.teamId);

  const name = userDisplayName(auth.user);
  const grant = yield* mintMemberJoin({ call, member: { id: auth.member.id, name }, nowMs });

  yield* ensureCallRoom(call);
  yield* Effect.when(
    markCallLive({ callId, starter: { kind: "member", memberId: auth.member.id }, nowMs }),
    () => call.status === "scheduled",
  );

  const participant = yield* ensureParticipant({
    callId,
    identity: memberIdentity(auth.member.id),
    displayName: name,
  }).pipe(
    Effect.flatMap((found) =>
      Option.match(found, {
        onNone: () => Effect.fail(new CallAccessDeniedError({ callId, reason: "notAllowed" })),
        onSome: (row) => Effect.succeed(row),
      }),
    ),
  );

  yield* Effect.when(sideEffects.scheduleListen({ callId }), () => call.status === "live");
  yield* analytics
    .sessionFromAuth(auth, { circleId: call.teamId })
    .capture("call_joined", { call_id: callId, participant_kind: "member" });

  return {
    url: grant.url,
    token: grant.token,
    identity: grant.identity,
    participantId: participant.id,
    roomName: call.roomName,
  };
});
