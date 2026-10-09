import type { MemoryScope, MemorySubject } from "#schema/index";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService, teamAccessibleBy } from "@reintersect/database";
import { Array, Effect } from "effect";
import { parseScopeKey, scopeKey } from "#schema/index";

export const readableScopes = Effect.fn("agentMemory.graph.scopes")(function* (
  subject: MemorySubject,
) {
  const db = yield* PrismaService;

  const [circles, repositories] = yield* Effect.all(
    [
      db.team.findMany({ where: teamAccessibleBy(subject), select: { id: true } }),
      db.agentMemory.groupBy({
        by: ["scopeKey"],
        where: {
          ...AGENT_MEMORY_CURRENT_WHERE,
          organizationId: subject.orgId,
          scopeKind: "repository",
          repositoryAvailable: true,
        },
      }),
    ],
    { concurrency: 2 },
  );
  const circleScopes = Array.map(
    circles,
    ({ id }): MemoryScope => ({ kind: "circle", organizationId: subject.orgId, teamId: id }),
  );
  const repositoryScopes = Array.filterMap(repositories, ({ scopeKey: key }) =>
    parseScopeKey({ organizationId: subject.orgId, scopeKey: key }),
  );
  const scopes: ReadonlyArray<MemoryScope> = [
    { kind: "member", organizationId: subject.orgId, memberId: subject.memberId },
    ...circleScopes,
    { kind: "workspace", organizationId: subject.orgId },
    ...repositoryScopes,
  ];

  return {
    scopes,
    keys: Array.map(scopes, scopeKey),
    circleKeys: Array.map(circleScopes, scopeKey),
  };
});
