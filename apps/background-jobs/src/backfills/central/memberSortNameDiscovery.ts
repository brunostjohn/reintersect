import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const WorkspacesWithStaleSortNames = Schema.Array(
  Schema.Struct({ id: Schema.String, stale: Schema.Number }),
);

export const discoverWorkspacesWithStaleSortNames = Effect.fn("backfills.memberSortName.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const after = request.cursor?.after
      ? Prisma.sql`AND person."organizationId" > ${request.cursor.after}`
      : Prisma.empty;
    const scope =
      request.scope.kind === "all"
        ? Prisma.empty
        : Prisma.sql`AND person."organizationId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
    const workspaces = yield* db
      .$queryRaw(Prisma.sql`
        SELECT person."organizationId" AS "id", COUNT(*)::int AS "stale"
        FROM "member" AS person
        JOIN "user" AS account ON account."id" = person."userId"
        WHERE person."createdAt" <= ${request.cutoff}::timestamp(3)
          AND person."sortName" IS DISTINCT FROM
            member_sort_name(account."name", account."firstName", account."lastName")
          ${after}
          ${scope}
        GROUP BY person."organizationId"
        ORDER BY person."organizationId"
        LIMIT ${MEDIA_PAGE_SIZE}
      `)
      .pipe(
        Effect.flatMap((rows) =>
          Schema.decodeUnknown(WorkspacesWithStaleSortNames)(rows).pipe(Effect.orDie),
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
  },
);
