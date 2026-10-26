import type { Paid } from "#middleware/index";
import {
  ACTIVITY_SETTLE_RETRY_SCHEDULE,
  ORIGIN_ACTOR_SELECT,
  resolveExternalActor,
  resolveMemberActivityRequest,
} from "@reintersect/background-jobs/services";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import {
  CallSideEffects,
  ensureCallRoom,
  ensureParticipant,
  markCallLive,
  mintExternalJoin,
} from "@reintersect/effect/calls";
import { CallAccessDeniedError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { actorIdentity, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";
import { loadConnectedCall } from "./connectedAccess";

export interface JoinCallAsPeerOptions {
  readonly mirrorId: string;
  readonly auth: Pick<Paid, "member" | "org" | "user" | "session">;
}

export const joinCallAsPeer = Effect.fn("calls.joinCallAsPeer")(function* ({
  mirrorId,
  auth,
}: JoinCallAsPeerOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const sideEffects = yield* CallSideEffects;

  const nowMs = yield* Clock.currentTimeMillis;
  const { call, callerPeer, linkNonce, mirror } = yield* loadConnectedCall({ mirrorId, auth });
  const originActor = yield* db.actor.findUniqueOrThrow({
    where: { id: auth.member.id },
    select: ORIGIN_ACTOR_SELECT,
  });
  const actor = yield* db.$transaction(
    Effect.gen(function* () {
      const tx = yield* Effect.serviceOptional(PrismaTransactionClientService).pipe(Effect.orDie);

      return yield* resolveExternalActor({
        tx,
        sourcePeer: callerPeer,
        originActor,
        originOrgName: auth.org.name,
        linkNonce,
      });
    }),
  );
  const { name } = actorIdentity(originActor);
  const grant = yield* mintExternalJoin({
    call,
    external: { actorId: actor.id, name, workspaceName: auth.org.name },
    nowMs,
  });

  yield* ensureCallRoom(call);
  yield* Effect.when(
    markCallLive({ callId: call.id, starter: { kind: "external", actorId: actor.id }, nowMs }),
    () => call.status === "scheduled",
  );

  const participant = yield* ensureParticipant({
    callId: call.id,
    identity: grant.identity,
    displayName: name,
  }).pipe(
    Effect.flatMap((found) =>
      Option.match(found, {
        onNone: () =>
          Effect.fail(new CallAccessDeniedError({ callId: mirrorId, reason: "notAllowed" })),
        onSome: (row) => Effect.succeed(row),
      }),
    ),
  );

  yield* Effect.when(sideEffects.scheduleListen({ callId: call.id }), () => call.status === "live");
  yield* resolveMemberActivityRequest({
    memberId: auth.member.id,
    subjects: [{ kind: "call", id: mirrorId }],
    requestIdentity: `mirror:${mirrorId}:join`,
  }).pipe(
    Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
    logAndIgnoreFailure({
      label: "Failed to settle the join request in Activity",
      context: { mirrorId },
    }),
  );
  yield* analytics.sessionFromAuth(auth, { circleId: mirror.teamId }).capture("call_joined", {
    call_id: call.id,
    participant_kind: "external",
    target_connection_id: callerPeer.connectionId,
  });

  return {
    url: grant.url,
    token: grant.token,
    identity: grant.identity,
    participantId: participant.id,
    roomName: call.roomName,
  };
});
