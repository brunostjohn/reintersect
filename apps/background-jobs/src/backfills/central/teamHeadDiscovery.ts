import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const WorkspacesMissingTeamHeads = Schema.Array(
  Schema.Struct({ id: Schema.String, missing: Schema.Number }),
);

export const discoverWorkspacesMissingTeamHeads = Effect.fn("backfills.teamHead.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const after = request.cursor?.after
      ? Prisma.sql`AND circle."orgId" > ${request.cursor.after}`
      : Prisma.empty;
    const scope =
      request.scope.kind === "all"
        ? Prisma.empty
        : Prisma.sql`AND circle."orgId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
    const workspaces = yield* db
      .$queryRaw(Prisma.sql`
        SELECT circle."orgId" AS "id", COUNT(*)::int AS "missing"
        FROM "Team" AS circle
        WHERE circle."createdAt" <= ${request.cutoff}::timestamp(3)
          AND NOT EXISTS (SELECT 1 FROM "TeamHead" AS head WHERE head."id" = circle."id")
          ${after}
          ${scope}
        GROUP BY circle."orgId"
        ORDER BY circle."orgId"
        LIMIT ${MEDIA_PAGE_SIZE}
      `)
      .pipe(
        Effect.flatMap((rows) =>
          Schema.decodeUnknown(WorkspacesMissingTeamHeads)(rows).pipe(Effect.orDie),
        ),
      );

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(workspaces, ({ id, missing }) => ({
        kind: "workspace",
        id,
        workspaceIds: [id],
        attributes: { missing },
      })),
    });
  },
);
