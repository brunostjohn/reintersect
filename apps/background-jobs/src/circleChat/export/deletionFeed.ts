import type { PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { inIdOrder } from "./records.ts";
import { keyed, keysetPage, pageRows } from "./scope.ts";

const TOMBSTONE_KEYSET = {
  id: Prisma.sql`tombstone."id"`,
  at: Prisma.sql`tombstone."deletedAt"`,
};

export const deletionPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(TOMBSTONE_KEYSET)}
    FROM "StructuringTombstone" AS tombstone
    WHERE tombstone."organizationId" = ${request.scope.organizationId}
      ${keysetPage(TOMBSTONE_KEYSET, request)}
  `);

export const deletionRecords = Effect.fn("circleChat.export.deletionRecords")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.structuringTombstone.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, kind: true, entityId: true, teamId: true, deletedAt: true },
    }),
  );

  return Array.map(rows, ({ teamId, deletedAt, ...tombstone }) => ({
    ...tombstone,
    circleId: teamId,
    deletedAt: deletedAt.toISOString(),
  }));
});
