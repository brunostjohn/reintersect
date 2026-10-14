import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const WorkspacesWithStaleLatestShares = Schema.Array(
  Schema.Struct({ id: Schema.String, stale: Schema.Number }),
);

export const discoverWorkspacesWithStaleLatestShares = Effect.fn(
  "backfills.circleLinkLatestShares.discover",
)(function* (request: DiscoverBackfillOptions) {
  const db = yield* PrismaService;

  const after = request.cursor?.after
    ? Prisma.sql`AND share."organizationId" > ${request.cursor.after}`
    : Prisma.empty;
  const scope =
    request.scope.kind === "all"
      ? Prisma.empty
      : Prisma.sql`AND share."organizationId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
  const workspaces = yield* db
    .$queryRaw(Prisma.sql`
      SELECT circle."organizationId" AS "id", COUNT(*)::int AS "stale"
      FROM (
        SELECT DISTINCT share."organizationId", share."teamId"
        FROM "ReferenceOccurrence" AS share
        WHERE share."teamId" IS NOT NULL
          ${after}
          ${scope}
      ) AS circle
      CROSS JOIN LATERAL reference_occurrence_stale_latest(circle."teamId", NULL) AS stale
      GROUP BY circle."organizationId"
      ORDER BY circle."organizationId"
      LIMIT ${MEDIA_PAGE_SIZE}
    `)
    .pipe(
      Effect.flatMap((rows) =>
        Schema.decodeUnknown(WorkspacesWithStaleLatestShares)(rows).pipe(Effect.orDie),
      ),
    );

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(workspaces, ({ id, stale }) => ({
      kind: "workspace",
      id,
      workspaceIds: [id],
      attributes: { stale },
    })),
  });
});
