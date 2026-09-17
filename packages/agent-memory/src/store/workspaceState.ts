import type { MemoryScope } from "#schema/index";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, pipe } from "effect";
import { scopeKey } from "#schema/index";
import { memoryScopeColumns } from "./rows";

export interface MemoriesChangedSinceOptions {
  readonly organizationId: string;
  readonly since: Date;
}

export interface MarkConsolidatedOptions {
  readonly at: Date;
  readonly organizationId: string;
}

const workspaceScope = (organizationId: string): MemoryScope => ({
  kind: "workspace",
  organizationId,
});

const workspaceProfileWhere = (organizationId: string) => ({
  organizationId_scopeKey: {
    organizationId,
    scopeKey: scopeKey(workspaceScope(organizationId)),
  },
});

export const consolidationState = Effect.fn("agentMemory.consolidationState")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const profile = yield* db.agentMemoryScopeProfile
    .findUnique({
      where: workspaceProfileWhere(organizationId),
      select: { consolidatedAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return pipe(
    profile,
    Option.flatMap(({ consolidatedAt }) => Option.fromNullable(consolidatedAt)),
  );
});

export const memoriesChangedSince = Effect.fn("agentMemory.memoriesChangedSince")(function* ({
  organizationId,
  since,
}: MemoriesChangedSinceOptions) {
  const db = yield* PrismaService;

  const changed = yield* db.agentMemory
    .findFirst({
      where: {
        organizationId,
        OR: [{ updatedAt: { gt: since } }, { supersededAt: { gt: since } }],
      },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.isSome(changed);
});

export const markConsolidated = Effect.fn("agentMemory.markConsolidated")(function* ({
  at,
  organizationId,
}: MarkConsolidatedOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemoryScopeProfile.upsert({
    where: workspaceProfileWhere(organizationId),
    create: { ...memoryScopeColumns(workspaceScope(organizationId)), consolidatedAt: at },
    update: { consolidatedAt: at },
  });
});
