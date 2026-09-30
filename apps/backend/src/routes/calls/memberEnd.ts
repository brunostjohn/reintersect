import type { Paid } from "#middleware/index";
import { PrismaService } from "@reintersect/database";
import { canEndCall, loadCallForMember, markCallEnded } from "@reintersect/effect/calls";
import { CallAccessDeniedError } from "@reintersect/effect/errors";
import { Array, Clock, Effect } from "effect";

type CallMemberAuth = Pick<Paid, "member" | "org">;

interface LastPresentMemberOptions {
  readonly callId: string;
  readonly memberId: string;
}

const isLastPresentMember = Effect.fn("calls.isLastPresentMember")(function* ({
  callId,
  memberId,
}: LastPresentMemberOptions) {
  const db = yield* PrismaService;

  const present = yield* db.callParticipant.findMany({
    where: { callId, kind: "member", present: true },
    select: { memberId: true },
  });

  return Array.every(present, (row) => row.memberId === memberId) && present.length > 0;
});

export interface EndCallAsMemberOptions {
  readonly callId: string;
  readonly auth: CallMemberAuth;
}

export const endCallAsMember = Effect.fn("calls.endCallAsMember")(function* ({
  callId,
  auth,
}: EndCallAsMemberOptions) {
  const nowMs = yield* Clock.currentTimeMillis;
  const { call, teamRole } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });
  const allowed =
    canEndCall({ call, memberId: auth.member.id, teamRole }) ||
    (yield* isLastPresentMember({ callId, memberId: auth.member.id }));

  yield* Effect.annotateCurrentSpan("call.end_allowed", allowed);

  if (!allowed) return yield* new CallAccessDeniedError({ callId, reason: "notAllowed" });

  yield* markCallEnded({ callId, reason: "endedByMember", endedById: auth.member.id, nowMs });

  return { status: "ended" as const };
});
