import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { TargetCircle } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

const targetTeam = Effect.fn("connect.targetTeam")(function* (targetPeer: TeamConnectionPeer) {
  const db = yield* PrismaService;

  const team = yield* Effect.transposeMapOption(Option.fromNullable(targetPeer.teamId), (id) =>
    db.team.findUnique({ where: { id }, select: { id: true, orgId: true } }),
  );

  return Option.map(Option.flatMap(team, Option.fromNullable), ({ id, orgId }) => ({
    teamId: id,
    orgId,
  }));
});

const fileOwner = Effect.fn("connect.fileOwner")(function* (
  { teamId, orgId }: TargetCircle,
  createdByMemberId: string | null,
) {
  const db = yield* PrismaService;

  const creator = yield* Effect.transposeMapOption(Option.fromNullable(createdByMemberId), (id) =>
    db.member.findFirst({ where: { id, organizationId: orgId }, select: { id: true } }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  if (Option.isSome(creator)) return Option.some(creator.value.id);

  const firstMember = yield* db.teamMember.findFirst({
    where: { teamId, disabled: false },
    orderBy: { createdAt: "asc" },
    select: { memberId: true },
  });

  return Option.map(Option.fromNullable(firstMember), ({ memberId }) => memberId);
});

export const targetFileOwner = Effect.fn("connect.targetFileOwner")(function* (
  targetPeer: TeamConnectionPeer,
  createdByMemberId: string | null,
) {
  const circle = yield* targetTeam(targetPeer);
  const owner = yield* Effect.transposeMapOption(circle, (found) =>
    fileOwner(found, createdByMemberId),
  ).pipe(Effect.map(Option.flatten));

  return Option.all({ circle, memberId: owner }).pipe(
    Option.map(({ circle: { teamId, orgId }, memberId }) => ({ teamId, orgId, memberId })),
  );
});
