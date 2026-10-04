import type { CallActor, CallEventKind } from "./types";
import { PrismaService } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Effect, Match, Option } from "effect";

const EVENT_SEED_PREFIX: Record<CallEventKind, string> = {
  callStarted: "call-started",
  callEnded: "call-ended",
};

const eventActorColumns = (actor: Option.Option<CallActor>) =>
  Option.match(actor, {
    onNone: () => ({ actorMemberId: null, actorId: null }),
    onSome: (known) =>
      Match.value(known).pipe(
        Match.discriminatorsExhaustive("kind")({
          member: ({ memberId }) => ({ actorMemberId: memberId, actorId: null }),
          external: ({ actorId }) => ({ actorMemberId: null, actorId }),
        }),
      ),
  });

const callActorId = (actor: CallActor) =>
  Match.value(actor).pipe(
    Match.discriminatorsExhaustive("kind")({
      member: ({ memberId }) => memberId,
      external: ({ actorId }) => actorId,
    }),
  );

export interface WriteCallEventOptions {
  readonly kind: CallEventKind;
  readonly callId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly actor: Option.Option<CallActor>;
  readonly atMs: number;
}

export const writeCallEvent = Effect.fn("calls.writeCallEvent")(function* ({
  kind,
  callId,
  postId,
  teamId,
  actor,
  atMs,
}: WriteCallEventOptions) {
  const db = yield* PrismaService;

  const id = deterministicUlid(atMs, `${EVENT_SEED_PREFIX[kind]}:${callId}`);
  const inserted = yield* db.teamMessageBoardPostEvent.createMany({
    data: [{ id, kind, rootPostId: postId, sortPath: id, callId, ...eventActorColumns(actor) }],
    skipDuplicates: true,
  });

  if (inserted.count === 0) return { eventId: id, created: false };

  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { eventCount: { increment: 1 } },
  });
  if (Option.isNone(actor)) return { eventId: id, created: true };

  yield* db.teamMessageBoardActivity.createMany({
    data: [{ id, createdAt: new Date(atMs), teamId, postId, actorId: callActorId(actor.value) }],
    skipDuplicates: true,
  });
  yield* db.teamMessageBoardEvent.updateMany({
    where: { postId, OR: [{ activitySortPath: null }, { activitySortPath: { lt: id } }] },
    data: { activitySortPath: id },
  });
  yield* db.team.updateMany({
    where: { id: teamId, OR: [{ latestActivityId: null }, { latestActivityId: { lt: id } }] },
    data: { latestActivityId: id },
  });

  return { eventId: id, created: true };
});
