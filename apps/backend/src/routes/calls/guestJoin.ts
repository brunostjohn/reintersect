import type { Call, CallParticipant } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { ensureCallRoom, mintGuestJoin } from "@reintersect/effect/calls";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";

export interface JoinCallAsGuestOptions {
  readonly call: Call;
  readonly participant: Pick<CallParticipant, "id" | "identity" | "guestName">;
}

const creatorSubject = Effect.fn("calls.guestAnalyticsSubject")(function* (
  call: Pick<Call, "createdById" | "teamId">,
) {
  const db = yield* PrismaService;

  const creator = yield* db.member
    .findUnique({ where: { id: call.createdById }, select: { userId: true, organizationId: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.orElseSucceed(() => Option.none()),
    );

  return Option.map(creator, ({ userId, organizationId }) => ({
    userId,
    orgId: organizationId,
    memberId: call.createdById,
    circleId: call.teamId,
  }));
});

export const joinCallAsGuest = Effect.fn("calls.joinCallAsGuest")(function* ({
  call,
  participant,
}: JoinCallAsGuestOptions) {
  const analytics = yield* AnalyticsService;

  const nowMs = yield* Clock.currentTimeMillis;
  const grant = yield* mintGuestJoin({ call, participant, nowMs });

  yield* ensureCallRoom(call);

  const subject = yield* creatorSubject(call);

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics
        .forSubject(resolved)
        .capture("call_joined", { call_id: call.id, participant_kind: "guest" }),
  });

  return { url: grant.url, token: grant.token, identity: grant.identity, roomName: call.roomName };
});
