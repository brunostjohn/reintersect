import type { Paid } from "#middleware/index";
import { PrismaService } from "@reintersect/database";
import { CALL_CIRCLE_SIDE_KINDS, markCallEnded } from "@reintersect/effect/calls";
import { CallAccessDeniedError } from "@reintersect/effect/errors";
import { Array, Clock, Effect } from "effect";
import { loadConnectedParticipant } from "./connectedAccess";

export interface EndCallAsPeerOptions {
  readonly mirrorId: string;
  readonly auth: Pick<Paid, "member" | "org">;
}

export const endCallAsPeer = Effect.fn("calls.endCallAsPeer")(function* ({
  mirrorId,
  auth,
}: EndCallAsPeerOptions) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const { call, actorId, participant } = yield* loadConnectedParticipant({ mirrorId, auth });
  const present = yield* db.callParticipant.findMany({
    where: { callId: call.id, kind: { in: [...CALL_CIRCLE_SIDE_KINDS] }, present: true },
    select: { id: true },
  });
  const lastPresent =
    Array.isNonEmptyReadonlyArray(present) &&
    Array.every(present, ({ id }) => id === participant.id);

  yield* Effect.annotateCurrentSpan("call.end_allowed", lastPresent);

  if (!lastPresent)
    return yield* new CallAccessDeniedError({ callId: mirrorId, reason: "notAllowed" });

  yield* markCallEnded({
    callId: call.id,
    reason: "endedByMember",
    endedById: null,
    endedByActorId: actorId,
    nowMs,
  });

  return { status: "ended" as const };
});
