import type { DmPair } from "#dmExtras/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, pipe } from "effect";

export const sharedCircleIds = Effect.fn("dmExtras.agent.sharedCircles")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const coverage = yield* db.teamMember.groupBy({
    by: ["teamId"],
    where: {
      disabled: false,
      memberId: { in: [pair.memberAId, pair.memberBId] },
      member: { deactivated: false, organizationId: pair.organizationId },
      team: { orgId: pair.organizationId },
    },
    _count: { _all: true },
    orderBy: { teamId: "asc" },
  });

  return pipe(
    coverage,
    Array.filter(({ _count }) => _count._all === 2),
    Array.map(({ teamId }) => teamId),
  );
});
