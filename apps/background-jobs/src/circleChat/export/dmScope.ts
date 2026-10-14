import type { ExportScope, Pseudonymiser } from "./types.ts";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { dayOf } from "./records.ts";
import { eligibleCircle, queryIds } from "./scope.ts";

export const eligibleOrganization = (scope: ExportScope, column: Prisma.Sql) => Prisma.sql`
  ${column} = ${scope.organizationId}
  AND NOT (${column} = ANY(${scope.optOuts}::text[]))
`;

export const eligibleCircleOrNone = (scope: ExportScope, teamId: Prisma.Sql) => Prisma.sql`
  (
    ${teamId} IS NULL
    OR EXISTS (
      SELECT 1 FROM "Team" AS circle WHERE circle."id" = ${teamId} AND ${eligibleCircle(scope)}
    )
  )
`;

export const liveDmMessage = (column: Prisma.Sql) => Prisma.sql`
  NOT EXISTS (
    SELECT 1 FROM "StructuringTombstone" AS gone
    WHERE gone."kind"::text = 'dmMessage' AND gone."entityId" = ${column}
  )
`;

export const changedLine = (changeKey: Prisma.Sql) =>
  Prisma.sql`regexp_replace(${changeKey}, '^(superseded:)?[a-zA-Z]+:', '')`;

export const promisesWithDeletedLines = Effect.fn("circleChat.export.promisesWithDeletedLines")(
  function* (promiseIds: ReadonlyArray<string>) {
    if (!Array.isNonEmptyReadonlyArray(promiseIds)) return new Set<string>();

    const ids = yield* queryIds(Prisma.sql`
      SELECT line."promiseId" AS "id"
      FROM (
        SELECT said."promiseId", said."lineMessageId" AS "messageId"
        FROM "MemberPromiseEvent" AS said
        WHERE said."promiseId" = ANY(${[...promiseIds]}::text[])
        UNION ALL
        SELECT change."promiseId", ${changedLine(Prisma.sql`change."changeKey"`)}
        FROM "MemberPromiseRevision" AS change
        WHERE change."promiseId" = ANY(${[...promiseIds]}::text[])
      ) AS line
      WHERE EXISTS (
        SELECT 1 FROM "StructuringTombstone" AS gone
        WHERE gone."kind"::text IN ('message', 'dmMessage') AND gone."entityId" = line."messageId"
      )
      GROUP BY line."promiseId"
    `);

    return new Set(ids);
  },
);

export interface DmPairIds {
  readonly memberAId: string;
  readonly memberBId: string;
}

export const dmWindowOf =
  (pseudonymiser: Pick<Pseudonymiser, "person">, at: Date) =>
  ({ memberAId, memberBId }: DmPairIds) =>
    `dm:${pseudonymiser.person(memberAId)}:${pseudonymiser.person(memberBId)}:${dayOf(at)}`;
