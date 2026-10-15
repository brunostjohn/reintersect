import type { Prisma as PrismaTypes } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { SUBJECT_ROLE_MEMORY_KINDS } from "#extraction/invariants";

export const upsertMemoryAliases = Effect.fn("agentMemory.upsertAliases")(function* (
  aliases: ReadonlyArray<PrismaTypes.AgentMemoryEntityAliasCreateManyInput>,
) {
  const db = yield* PrismaService;

  if (aliases.length === 0) return;

  const sameAlias = (
    left: PrismaTypes.AgentMemoryEntityAliasCreateManyInput,
    right: PrismaTypes.AgentMemoryEntityAliasCreateManyInput,
  ) =>
    left.organizationId === right.organizationId &&
    left.scopeKey === right.scopeKey &&
    left.aliasNormalized === right.aliasNormalized;
  const rows = Array.dedupeWith(aliases, sameAlias).map((first) => ({
    ...Array.findLast(aliases, (alias) => sameAlias(first, alias)).pipe(Option.getOrThrow),
    id: first.id,
    createdAt: first.createdAt,
  }));

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "AgentMemoryEntityAlias" (
      "id", "organizationId", "scopeKey", "memoryId", "alias", "aliasNormalized",
      "canonicalName", "canonicalNormalized", "memberId", "source", "createdAt", "updatedAt"
    )
    SELECT "id", "organizationId", "scopeKey", "memoryId", "alias", "aliasNormalized",
      "canonicalName", "canonicalNormalized", "memberId", "source"::"AgentMemoryEntityAliasSource",
      "createdAt", (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS row(
      "id" text, "organizationId" text, "scopeKey" text, "memoryId" text,
      "alias" text, "aliasNormalized" text, "canonicalName" text, "canonicalNormalized" text,
      "memberId" text, "source" text, "createdAt" timestamp
    )
    ON CONFLICT ("organizationId", "scopeKey", "aliasNormalized") DO UPDATE SET
      "alias" = EXCLUDED."alias",
      "canonicalName" = EXCLUDED."canonicalName",
      "canonicalNormalized" = EXCLUDED."canonicalNormalized",
      "memberId" = EXCLUDED."memberId",
      "memoryId" = EXCLUDED."memoryId",
      "source" = EXCLUDED."source",
      "updatedAt" = EXCLUDED."updatedAt"
  `);
});

interface SupersedeMemoryBatchOptions {
  readonly organizationId: string;
  readonly replacements: ReadonlyArray<{
    readonly previousId: string;
    readonly newId: string;
    readonly scopeKey: string;
    readonly crossScopeKey: string | null;
    readonly aboutMemberId: string | null;
    readonly recordedAt: Date;
  }>;
}

const APPLIED_SUPERSESSIONS = Schema.Array(
  Schema.Struct({
    previousId: Schema.String,
    newId: Schema.String,
  }),
);

export const supersedeMemoryBatch = Effect.fn("agentMemory.supersedeBatch")(function* ({
  organizationId,
  replacements,
}: SupersedeMemoryBatchOptions) {
  const db = yield* PrismaService;

  if (replacements.length === 0) return [];

  const result = yield* db.$queryRaw(Prisma.sql`
    WITH candidates AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(replacements.map((row, position) => ({ ...row, position })))}::jsonb)
      AS row("previousId" text, "newId" text, "scopeKey" text, "crossScopeKey" text,
        "aboutMemberId" text, "recordedAt" timestamp, position integer)
    ), eligible AS (
      SELECT candidate.* FROM candidates candidate
      JOIN "AgentMemory" memory ON memory.id = candidate."previousId"
      WHERE memory."organizationId" = ${organizationId}
        AND memory."supersededAt" IS NULL AND memory."forgottenAt" IS NULL
        AND (memory."scopeKey" = candidate."scopeKey" OR (
          memory."scopeKey" = candidate."crossScopeKey"
          AND memory.kind::text IN (${Prisma.join(SUBJECT_ROLE_MEMORY_KINDS)})
          AND memory."aboutMemberId" = candidate."aboutMemberId"
        ))
      ORDER BY memory.id, candidate.position
      FOR NO KEY UPDATE OF memory
    ), winners AS (
      SELECT DISTINCT ON ("previousId") * FROM eligible ORDER BY "previousId", position
    )
    UPDATE "AgentMemory" memory SET
      "supersededAt" = winner."recordedAt",
      "supersededById" = winner."newId",
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM winners winner
    WHERE memory.id = winner."previousId"
      AND memory."supersededAt" IS NULL AND memory."forgottenAt" IS NULL
    RETURNING memory.id AS "previousId", memory."supersededById" AS "newId"
  `);
  const applied = yield* Schema.decodeUnknown(APPLIED_SUPERSESSIONS)(result).pipe(Effect.orDie);

  if (applied.length === 0) return [];

  const appliedIds = HashSet.fromIterable(applied.map(({ newId }) => newId));
  const written = replacements.filter(({ newId }) => HashSet.has(appliedIds, newId));

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "AgentMemoryRelation" relation SET
      "supersededAt" = replacement."recordedAt"
    FROM jsonb_to_recordset(${JSON.stringify(written)}::jsonb)
      AS replacement("previousId" text, "recordedAt" timestamp)
    WHERE relation."memoryId" = replacement."previousId"
      AND relation."supersededAt" IS NULL AND relation."forgottenAt" IS NULL
  `);
  yield* db.agentMemoryEntityAlias.deleteMany({
    where: { memoryId: { in: applied.map(({ previousId }) => previousId) } },
  });

  return written.map(({ previousId, newId }) => ({ previousId, newId }));
});
