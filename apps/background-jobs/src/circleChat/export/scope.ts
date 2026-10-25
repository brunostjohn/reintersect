import type { ExportScope, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, Schema } from "effect";
import { EXPORT_STATEMENT_TIMEOUT, EXPORT_TRANSACTION_TIMEOUT } from "./limits.ts";

const PageRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String, at: Schema.Date }));

const IdRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

export const eligibleCircle = (scope: ExportScope) => Prisma.sql`
  circle."orgId" = ${scope.organizationId}
  AND NOT (circle."orgId" = ANY(${scope.optOuts}::text[]))
`;

const notTombstoned = (kind: "message" | "conversation", column: Prisma.Sql) => Prisma.sql`
  NOT EXISTS (
    SELECT 1 FROM "StructuringTombstone" AS gone
    WHERE gone."kind"::text = ${kind} AND gone."entityId" = ${column}
  )
`;

const replicaFromOptedOut = (scope: ExportScope, replicaColumn: Prisma.Sql, id: Prisma.Sql) =>
  Prisma.sql`
    EXISTS (
      SELECT 1
      FROM "ConnectReplica" AS replica
      JOIN "ConnectObject" AS object ON object."id" = replica."objectId"
      JOIN "TeamConnectionPeer" AS origin ON origin."id" = object."originPeerId"
      WHERE ${replicaColumn} = ${id}
        AND origin."organizationId" = ANY(${scope.optOuts}::text[])
    )
  `;

export const liveMessage = (scope: ExportScope, alias: string) => {
  const message = Prisma.raw(`"${alias}"`);

  return Prisma.sql`
    ${message}."uploadStaged" = false
    AND ${notTombstoned("message", Prisma.sql`${message}."id"`)}
    AND NOT ${replicaFromOptedOut(scope, Prisma.sql`replica."commentId"`, Prisma.sql`${message}."id"`)}
    AND NOT EXISTS (
      SELECT 1
      FROM "Actor" AS author
      JOIN "TeamConnectionPeer" AS peer ON peer."id" = author."sourcePeerId"
      WHERE author."id" = ${message}."authorId"
        AND peer."organizationId" = ANY(${scope.optOuts}::text[])
    )
  `;
};

export const liveConversation = (scope: ExportScope, column: Prisma.Sql) => Prisma.sql`
  ${notTombstoned("conversation", column)}
  AND NOT ${replicaFromOptedOut(scope, Prisma.sql`replica."postId"`, column)}
`;

export interface KeysetColumns {
  readonly id: Prisma.Sql;
  readonly at: Prisma.Sql;
}

export const keyed = ({ id, at }: KeysetColumns) =>
  Prisma.sql`${id} AS "id", to_char(${at}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "at"`;

export const keysetPage = ({ id, at }: KeysetColumns, request: PageRequest) => Prisma.sql`
  AND (
    ${at} > ${request.cursor.at}::timestamp(3)
    OR (${at} = ${request.cursor.at}::timestamp(3) AND ${id} COLLATE "C" > ${request.cursor.key})
  )
  AND ${at} < ${request.settleBefore}::timestamp(3)
  ORDER BY ${at}, ${id} COLLATE "C"
  LIMIT ${request.limit}
`;

const STATEMENT_TIMEOUT_SQL = Prisma.sql`
  SELECT set_config('statement_timeout', ${String(Duration.toMillis(EXPORT_STATEMENT_TIMEOUT))}, true)
`;

export const boundedQuery = Effect.fn("circleChat.export.boundedQuery")(function* (
  query: Prisma.Sql,
) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    db.$queryRaw(STATEMENT_TIMEOUT_SQL).pipe(Effect.zipRight(db.$queryRaw(query))),
    { timeout: Duration.toMillis(EXPORT_TRANSACTION_TIMEOUT) },
  );
});

export const boundedExecute = Effect.fn("circleChat.export.boundedExecute")(function* (
  statement: Prisma.Sql,
) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    db.$queryRaw(STATEMENT_TIMEOUT_SQL).pipe(Effect.zipRight(db.$executeRaw(statement))),
    { timeout: Duration.toMillis(EXPORT_TRANSACTION_TIMEOUT) },
  );
});

export const pageRows = (query: Prisma.Sql) =>
  boundedQuery(query).pipe(
    Effect.flatMap((rows) => Schema.decodeUnknown(PageRowsSchema)(rows).pipe(Effect.orDie)),
  );

export const queryIds = (query: Prisma.Sql) =>
  boundedQuery(query).pipe(
    Effect.flatMap((rows) => Schema.decodeUnknown(IdRowsSchema)(rows).pipe(Effect.orDie)),
    Effect.map((rows) => Array.map(rows, ({ id }) => id)),
  );

export const exportOrganizations = queryIds(Prisma.sql`
  SELECT organization."id" FROM "organization" AS organization
  ORDER BY organization."id" COLLATE "C"
`);
