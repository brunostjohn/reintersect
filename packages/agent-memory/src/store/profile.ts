import type { Prisma as PrismaTypes } from "@reintersect/database";
import type { MemoryScope, ProfileSummaryKind, ScopeProfile } from "#schema/index";
import { createId } from "@paralleldrive/cuid2";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Clock, Effect, Array as EffectArray, Match, Option, pipe } from "effect";
import { scopeKey } from "#schema/index";
import { MEMORY_ROW_SELECT, memoryRowScope, memoryScopeColumns, toMemoryRow } from "./rows";

export interface GetScopeProfilesOptions {
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export interface PutScopeProfileOptions {
  readonly factsRevision: number;
  readonly model: string | null;
  readonly promptVersion: string;
  readonly scope: MemoryScope;
  readonly summary: string;
  readonly summaryKind: ProfileSummaryKind;
}

export interface ListForSummaryOptions {
  readonly limit: number;
  readonly scope: MemoryScope;
}

const PROFILE_SELECT = {
  organizationId: true,
  scopeKey: true,
  repositoryFullName: true,
  summary: true,
  summaryKind: true,
  knowHow: true,
  knowHowGeneratedAt: true,
  knowHowModel: true,
  knowHowVersion: true,
  factsRevision: true,
  summarizedRevision: true,
  updatedAt: true,
  member: { select: { user: { select: { firstName: true } } } },
  team: { select: { name: true } },
  organization: { select: { name: true } },
} satisfies PrismaTypes.AgentMemoryScopeProfileSelect;

const UNKNOWN_MEMBER_NAME = "Teammate";
const UNKNOWN_CIRCLE_NAME = "Circle";
const UNKNOWN_REPOSITORY_NAME = "Repository";

const UNKNOWN_PAIR_NAME = "Direct conversation";

const summaryKindOf = (value: string | null) =>
  value === "model" || value === "fallback" ? value : null;

const profileWhere = (scopes: ReadonlyArray<MemoryScope>) => ({
  OR: scopes.map((scope) => ({
    organizationId: scope.organizationId,
    scopeKey: scopeKey(scope),
  })),
});

export const bumpScopeRevisions = Effect.fn("agentMemory.bumpScopeRevisions")(function* (
  scopes: ReadonlyArray<MemoryScope>,
) {
  const db = yield* PrismaService;

  const rows = EffectArray.dedupeWith(
    scopes,
    (left, right) =>
      left.organizationId === right.organizationId && scopeKey(left) === scopeKey(right),
  ).map((scope) => ({ ...memoryScopeColumns(scope), id: createId() }));

  yield* Effect.annotateCurrentSpan({ "memory.scope_revisions.count": rows.length });

  if (rows.length === 0) return;

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "AgentMemoryScopeProfile" (
      "id", "organizationId", "scopeKind", "scopeKey", "memberId", "teamId",
      "repositoryId", "repositoryFullName", "factsRevision", "updatedAt"
    )
    SELECT
      row."id", row."organizationId", row."scopeKind"::"AgentMemoryScopeKind",
      row."scopeKey", row."memberId", row."teamId", row."repositoryId",
      row."repositoryFullName", 1, (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS row(
      "organizationId" text, "scopeKind" text, "scopeKey" text, "memberId" text,
      "teamId" text, "repositoryId" text, "repositoryFullName" text, "id" text
    )
    ORDER BY row."organizationId", row."scopeKey"
    ON CONFLICT ("organizationId", "scopeKey") DO UPDATE SET
      "factsRevision" = "AgentMemoryScopeProfile"."factsRevision" + 1,
      "updatedAt" = EXCLUDED."updatedAt"
  `);
});

export const getScopeProfiles = Effect.fn("agentMemory.getScopeProfiles")(function* ({
  scopes,
}: GetScopeProfilesOptions) {
  const db = yield* PrismaService;

  if (scopes.length === 0) return EffectArray.empty<ScopeProfile>();

  const rows = yield* db.agentMemoryScopeProfile.findMany({
    where: profileWhere(scopes),
    select: PROFILE_SELECT,
  });

  return pipe(
    rows,
    EffectArray.filterMap((row) =>
      pipe(
        memoryRowScope(row),
        Option.map(
          (scope): ScopeProfile => ({
            scope,
            displayName: Match.value(scope).pipe(
              Match.discriminatorsExhaustive("kind")({
                member: () => row.member?.user.firstName ?? UNKNOWN_MEMBER_NAME,
                circle: () => row.team?.name ?? UNKNOWN_CIRCLE_NAME,
                workspace: () => row.organization.name,
                repository: () => row.repositoryFullName ?? UNKNOWN_REPOSITORY_NAME,
                pair: () => UNKNOWN_PAIR_NAME,
              }),
            ),
            summary: row.summary,
            summaryKind: summaryKindOf(row.summaryKind),
            knowHow: row.knowHow,
            knowHowGeneratedAt: row.knowHowGeneratedAt,
            knowHowModel: row.knowHowModel,
            knowHowVersion: row.knowHowVersion,
            factsRevision: row.factsRevision,
            summarizedRevision: row.summarizedRevision,
            updatedAt: row.updatedAt,
          }),
        ),
      ),
    ),
  );
});

export const putScopeProfile = Effect.fn("agentMemory.putScopeProfile")(function* ({
  factsRevision,
  model,
  promptVersion,
  scope,
  summary,
  summaryKind,
}: PutScopeProfileOptions) {
  const db = yield* PrismaService;

  const key = scopeKey(scope);
  const summarizedAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.agentMemoryScopeProfile.upsert({
    where: { organizationId_scopeKey: { organizationId: scope.organizationId, scopeKey: key } },
    create: { ...memoryScopeColumns(scope), factsRevision },
    update: {},
  });

  const applied = yield* db.agentMemoryScopeProfile.updateMany({
    where: {
      organizationId: scope.organizationId,
      scopeKey: key,
      OR: [
        { summarizedRevision: { lt: factsRevision } },
        { summarizedRevision: factsRevision, summaryKind: { not: "model" } },
      ],
    },
    data: {
      summary,
      summaryKind,
      summaryModel: model,
      summaryVersion: promptVersion,
      summarizedRevision: factsRevision,
      summarizedAt,
      refreshFailures: 0,
    },
  });

  return applied.count > 0;
});

export const listForSummary = Effect.fn("agentMemory.listForSummary")(function* ({
  limit,
  scope,
}: ListForSummaryOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemory.findMany({
    where: {
      organizationId: scope.organizationId,
      scopeKey: scopeKey(scope),
      ...AGENT_MEMORY_CURRENT_WHERE,
    },
    select: MEMORY_ROW_SELECT,
    orderBy: [
      { salience: "asc" },
      { lastUsedAt: { sort: "desc", nulls: "last" } },
      { createdAt: "desc" },
    ],
    take: limit,
  });

  return pipe(rows, EffectArray.filterMap(toMemoryRow));
});
