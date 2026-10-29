import type { MemoryScopeCircle } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";

export const PUBLIC_CIRCLE_MEMORY_SCOPES_MAX = 100;

export interface PublicCirclesWithMemoryOptions {
  readonly organizationId: string;
  readonly exceptCircleId?: string;
}

export const publicCirclesWithMemory = Effect.fn("memory.publicCirclesWithMemory")(function* ({
  organizationId,
  exceptCircleId,
}: PublicCirclesWithMemoryOptions) {
  const db = yield* PrismaService;

  const circles = yield* db.agentMemory.groupBy({
    by: ["teamId"],
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId,
      scopeKind: "circle",
      ...Option.match(Option.fromNullable(exceptCircleId), {
        onNone: () => ({}),
        onSome: (circleId) => ({ teamId: { not: circleId } }),
      }),
      team: { is: { orgId: organizationId, visibility: "public" } },
    },
    _max: { createdAt: true },
    orderBy: [{ _max: { createdAt: "desc" } }, { teamId: "asc" }],
    take: PUBLIC_CIRCLE_MEMORY_SCOPES_MAX,
  });

  yield* Effect.annotateCurrentSpan({ "memory.public_circle_count": circles.length });

  return Array.filterMap(circles, ({ teamId }) =>
    Option.map(
      Option.fromNullable(teamId),
      (id): MemoryScopeCircle => ({ kind: "circle", organizationId, teamId: id }),
    ),
  );
});

export interface PublicCircleMemoryScopesOptions {
  readonly organizationId: string;
  readonly circleId: string;
  readonly connected: boolean;
}

export const publicCircleMemoryScopes = Effect.fn("memory.publicCircleMemoryScopes")(function* ({
  organizationId,
  circleId,
  connected,
}: PublicCircleMemoryScopesOptions) {
  const db = yield* PrismaService;

  if (connected) return Array.empty<MemoryScopeCircle>();

  const speaking = yield* db.team.count({
    where: { id: circleId, orgId: organizationId, external: false },
  });

  if (speaking === 0) return Array.empty<MemoryScopeCircle>();

  return yield* publicCirclesWithMemory({ organizationId, exceptCircleId: circleId });
});
