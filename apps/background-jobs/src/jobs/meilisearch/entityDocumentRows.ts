import type { EntityDocumentKey } from "./entityDocuments";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";

const EntityDocumentRow = Schema.Struct({
  organizationId: Schema.String,
  scopeKey: Schema.String,
  normalizedName: Schema.String,
  scopeKind: Schema.Literal("member", "circle", "workspace", "repository", "pair"),
  name: Schema.String,
  type: Schema.String,
  memberId: Schema.NullOr(Schema.String),
  text: Schema.String,
  memoryCount: Schema.Number,
  updatedAt: Schema.Number,
});

export const loadEntityDocumentRows = Effect.fn("meilisearch.loadEntityDocumentRows")(function* (
  keys: ReadonlyArray<EntityDocumentKey>,
) {
  const db = yield* PrismaService;

  if (keys.length === 0) return [];

  const rows = yield* db.$queryRaw(Prisma.sql`
    WITH keys AS (
      SELECT DISTINCT * FROM (VALUES ${Prisma.join(
        Array.map(
          keys,
          (key) =>
            Prisma.sql`(${key.organizationId}::text, ${key.scopeKey}::text, ${key.normalizedName}::text)`,
        ),
      )}) AS k("organizationId", "scopeKey", "normalizedName")
    )
    SELECT k.*, summary.* FROM keys k
    CROSS JOIN LATERAL (
      WITH current AS MATERIALIZED (
        SELECT e.id, e.name, e.type, e."memberId", e."createdAt", e."memoryId",
          m."scopeKind", m.salience, m."updatedAt"
        FROM "AgentMemoryEntity" e
        JOIN "AgentMemory" m ON m.id = e."memoryId"
        WHERE e."organizationId" = k."organizationId" AND e."scopeKey" = k."scopeKey"
          AND e."normalizedName" = k."normalizedName"
          AND m."supersededAt" IS NULL AND m."forgottenAt" IS NULL AND m."retiredAt" IS NULL
      )
      SELECT newest.name, newest."scopeKind"::text AS "scopeKind",
        (SELECT type::text FROM current GROUP BY type ORDER BY count(*) DESC, type::text LIMIT 1) AS type,
        (SELECT "memberId" FROM current WHERE "memberId" IS NOT NULL ORDER BY id LIMIT 1) AS "memberId",
        (SELECT m.text FROM (
          SELECT "memoryId" FROM current
          ORDER BY CASE salience WHEN 'core' THEN 0 WHEN 'useful' THEN 1 ELSE 2 END,
            "updatedAt" DESC, id LIMIT 1
        ) best JOIN "AgentMemory" m ON m.id = best."memoryId") AS text,
        (SELECT count(*)::integer FROM current) AS "memoryCount",
        (SELECT floor(extract(epoch FROM max("updatedAt")))::double precision FROM current) AS "updatedAt"
      FROM (SELECT name, "scopeKind" FROM current ORDER BY "createdAt" DESC, id LIMIT 1) newest
    ) summary
  `);

  return yield* Schema.decodeUnknown(Schema.Array(EntityDocumentRow))(rows);
});
