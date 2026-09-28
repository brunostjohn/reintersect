import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, pipe } from "effect";

export const CIRCLE_AUDIENCE_LIMIT = 200;

interface LoadCircleAudienceOptions {
  readonly circleId: string;
  readonly orgId: string;
}

const activeCircleMemberWhere = (orgId: string) =>
  ({
    disabled: false,
    member: { deactivated: false, organizationId: orgId },
    team: { orgId },
  }) satisfies Prisma.TeamMemberWhereInput;

export const loadCircleAudience = Effect.fn("circleAgent.loadCircleAudience")(function* ({
  circleId,
  orgId,
}: LoadCircleAudienceOptions) {
  const db = yield* PrismaService;

  const members = yield* db.teamMember.findMany({
    where: { ...activeCircleMemberWhere(orgId), teamId: circleId },
    select: { memberId: true },
  });

  if (!Array.isNonEmptyReadonlyArray(members)) return [circleId];

  const memberIds = Array.map(members, ({ memberId }) => memberId);
  const coverage = yield* db.teamMember.groupBy({
    by: ["teamId"],
    where: { ...activeCircleMemberWhere(orgId), memberId: { in: memberIds } },
    _count: { _all: true },
    orderBy: { teamId: "asc" },
  });

  yield* Effect.annotateCurrentSpan({ "circleAudience.memberCount": memberIds.length });

  return pipe(
    coverage,
    Array.filter(({ _count, teamId }) => _count._all === memberIds.length && teamId !== circleId),
    Array.map(({ teamId }) => teamId),
    Array.take(CIRCLE_AUDIENCE_LIMIT - 1),
    Array.prepend(circleId),
  );
});
