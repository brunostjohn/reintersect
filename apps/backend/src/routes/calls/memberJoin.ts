import type { Paid } from "#middleware/index";
import {
  ACTIVITY_SETTLE_RETRY_SCHEDULE,
  resolveMemberActivityRequest,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  CallSideEffects,
  claimDmRingOutcome,
  ensureCallRoom,
  ensureParticipant,
  isDmCall,
  loadCallForMember,
  markCallLive,
  memberIdentity,
  mintMemberJoin,
} from "@reintersect/effect/calls";
import { CallAccessDeniedError, CallNotJoinableError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure, userDisplayName } from "@reintersect/effect/utils";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Clock, Effect, Option } from "effect";

export interface JoinCallAsMemberOptions {
  readonly callId: string;
  readonly auth: Pick<Paid, "member" | "org" | "user" | "session">;
  readonly roomDevice?: boolean;
}

export const joinCallAsMember = Effect.fn("calls.joinCallAsMember")(function* ({
  callId,
  auth,
  roomDevice: roomDeviceRequested = false,
}: JoinCallAsMemberOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const sideEffects = yield* CallSideEffects;

  const nowMs = yield* Clock.currentTimeMillis;
  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  yield* Effect.transposeMapOption(Option.fromNullable(call.teamId), assertCircleWritableViaPrisma);

  if (call.ringOutcome === "declined" || call.ringOutcome === "missed") {
    return yield* new CallNotJoinableError({ callId, reason: "ended" });
  }

  const identity = memberIdentity(auth.member.id);
  const stored = yield* db.callParticipant.findUnique({
    where: { callId_identity: { callId, identity } },
    select: { roomDevice: true },
  });
  const roomDevice =
    stored?.roomDevice === true ||
    (roomDeviceRequested && call.origin === "room" && call.createdById === auth.member.id);

  const name = userDisplayName(auth.user);
  const grant = yield* mintMemberJoin({
    call,
    member: { id: auth.member.id, name },
    nowMs,
    roomDevice,
  });

  yield* ensureCallRoom(call);
  yield* Effect.when(
    markCallLive({ callId, starter: { kind: "member", memberId: auth.member.id }, nowMs }),
    () => call.status === "scheduled",
  );

  const participant = yield* ensureParticipant({ callId, identity, displayName: name }).pipe(
    Effect.flatMap((found) =>
      Option.match(found, {
        onNone: () => Effect.fail(new CallAccessDeniedError({ callId, reason: "notAllowed" })),
        onSome: (row) => Effect.succeed(row),
      }),
    ),
  );

  yield* db.callParticipant
    .update({ where: { id: participant.id }, data: { roomDevice: true } })
    .pipe(Effect.when(() => roomDevice && !participant.roomDevice));

  yield* Effect.when(sideEffects.scheduleListen({ callId }), () => call.status === "live");
  yield* Effect.when(
    claimDmRingOutcome({ callId, outcome: "answered", nowMs }),
    () => isDmCall(call) && call.createdById !== auth.member.id,
  );

  const dmPartner = Option.filter(
    Option.fromNullable(call.dmMemberAId === auth.member.id ? call.dmMemberBId : call.dmMemberAId),
    () => isDmCall(call),
  );

  yield* resolveMemberActivityRequest({
    memberId: auth.member.id,
    subjects: [
      { kind: "call", id: callId },
      ...Option.toArray(Option.map(dmPartner, (id) => ({ kind: "dm" as const, id }))),
    ],
    requestIdentity: `call:${callId}:join`,
    readsSubject: ({ kind }) => kind === "call",
  }).pipe(
    Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
    logAndIgnoreFailure({
      label: "Failed to settle the join request in Activity",
      context: { callId },
    }),
  );
  yield* analytics
    .sessionFromAuth(auth, { circleId: call.teamId ?? undefined })
    .capture("call_joined", { call_id: callId, participant_kind: "member" });

  return {
    url: grant.url,
    token: grant.token,
    identity: grant.identity,
    participantId: participant.id,
    roomName: call.roomName,
    roomDevice,
  };
});
