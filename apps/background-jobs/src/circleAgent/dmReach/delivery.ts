import type { JoinedMemberIdsOptions, ResolveReplyDeliveryOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, pipe } from "effect";
import { ReplyDelivery } from "./types.ts";

export const joinedMemberIds = Effect.fn("circleAgent.dmReach.joinedMembers")(function* ({
  circleId,
  memberIds,
}: JoinedMemberIdsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(memberIds)) return HashSet.empty<string>();

  const memberships = yield* db.teamMember.findMany({
    where: {
      teamId: circleId,
      memberId: { in: Array.dedupe(memberIds) },
      disabled: false,
      joinedAt: { not: null },
      member: { deactivated: false },
    },
    select: { memberId: true },
  });

  return HashSet.fromIterable(Array.map(memberships, ({ memberId }) => memberId));
});

export const resolveReplyDelivery = Effect.fn("circleAgent.dmReach.resolveReplyDelivery")(
  function* ({ turnId, circleId, askerMemberId }: ResolveReplyDeliveryOptions) {
    const db = yield* PrismaService;

    const reads = yield* db.circleAgentAction.findMany({
      where: { turnId, kind: "dmRead" },
      select: { participantMemberIds: true },
    });

    if (!Array.isNonEmptyReadonlyArray(reads)) return ReplyDelivery.Public();

    const participants = pipe(
      reads,
      Array.flatMap(({ participantMemberIds }) => participantMemberIds),
      Array.prepend(askerMemberId),
      Array.dedupe,
    );
    const joined = yield* joinedMemberIds({ circleId, memberIds: participants });
    const outsideMemberIds = Array.filter(
      participants,
      (memberId) => !HashSet.has(joined, memberId),
    );

    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": turnId,
      "circle_agent.dm_reads": reads.length,
      "circle_agent.dm_outside_participants": outsideMemberIds.length,
    });

    return Array.match(outsideMemberIds, {
      onEmpty: () => ReplyDelivery.Public(),
      onNonEmpty: (outside) => ReplyDelivery.Private({ outsideMemberIds: outside }),
    });
  },
);
