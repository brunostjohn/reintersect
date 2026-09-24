import type { Prisma } from "@reintersect/database";
import type { MemoryScope } from "#schema/index";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Effect, Option, pipe } from "effect";
import { scopeKey } from "#schema/index";
import { memoryScopeColumns } from "./rows";

const MEMBER_KNOW_HOW_FACT_LIMIT = 150;

export interface MemoriesChangedSinceOptions {
  readonly organizationId: string;
  readonly since: Date;
}

export interface MarkConsolidatedOptions {
  readonly at: Date;
  readonly organizationId: string;
}

export interface MemberKnowHowFactsOptions {
  readonly organizationId: string;
}

export interface KnowHowSourcesChangedSinceOptions {
  readonly organizationId: string;
  readonly since: Date;
}

export interface PutKnowHowOptions {
  readonly generatedAt: Date;
  readonly knowHow: string;
  readonly model: string;
  readonly organizationId: string;
  readonly version: string;
}

const IMPERSONAL_MEMBER_KNOW_HOW_WHERE = {
  scopeKind: "member",
  kind: { in: ["knowledge", "decision"] },
  aboutMemberId: null,
  entities: { none: { type: "person" } },
} satisfies Prisma.AgentMemoryWhereInput;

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

export const memberKnowHowFacts = Effect.fn("agentMemory.memberKnowHowFacts")(function* ({
  organizationId,
}: MemberKnowHowFactsOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemory.findMany({
    where: { organizationId, ...IMPERSONAL_MEMBER_KNOW_HOW_WHERE, ...AGENT_MEMORY_CURRENT_WHERE },
    select: { text: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: MEMBER_KNOW_HOW_FACT_LIMIT,
  });
});

export const knowHowSourcesChangedSince = Effect.fn("agentMemory.knowHowSourcesChangedSince")(
  function* ({ organizationId, since }: KnowHowSourcesChangedSinceOptions) {
    const db = yield* PrismaService;

    const changed = yield* db.agentMemory.findFirst({
      where: {
        organizationId,
        ...IMPERSONAL_MEMBER_KNOW_HOW_WHERE,
        OR: [{ createdAt: { gt: since } }, { supersededAt: { gt: since } }],
      },
      select: { id: true },
    });

    return changed !== null;
  },
);

export const putKnowHow = Effect.fn("agentMemory.putKnowHow")(function* ({
  generatedAt,
  knowHow,
  model,
  organizationId,
  version,
}: PutKnowHowOptions) {
  const db = yield* PrismaService;

  const columns = {
    knowHow,
    knowHowGeneratedAt: generatedAt,
    knowHowModel: model,
    knowHowVersion: version,
  };

  yield* db.agentMemoryScopeProfile.upsert({
    where: workspaceProfileWhere(organizationId),
    create: { ...memoryScopeColumns(workspaceScope(organizationId)), ...columns },
    update: columns,
  });
});
