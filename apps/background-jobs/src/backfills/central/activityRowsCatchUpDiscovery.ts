import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

export const STALE_ACTIVITY_ROW = Prisma.sql`(
  item."seenAt" IS DISTINCT FROM item."readAt"
  OR item."doneAt" IS DISTINCT FROM item."deletedAt"
  OR item."tier"::text <> CASE WHEN item."hasOpenRequest" THEN 'needsYou' ELSE 'worthKnowing' END
  OR (item."state" = 'new' AND NOT item."unread")
  OR (item."state" = 'seen' AND item."unread")
)`;

const WorkspacesWithStaleRows = Schema.Array(
  Schema.Struct({ id: Schema.String, stale: Schema.Number }),
);

export const discoverWorkspacesWithStaleActivityRows = Effect.fn(
  "backfills.activityRowsCatchUp.discover",
)(function* (request: DiscoverBackfillOptions) {
  const db = yield* PrismaService;

  const after = request.cursor?.after
    ? Prisma.sql`AND member."organizationId" > ${request.cursor.after}`
    : Prisma.empty;
  const scope =
    request.scope.kind === "all"
      ? Prisma.empty
      : Prisma.sql`AND member."organizationId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
  const workspaces = yield* db
    .$queryRaw(Prisma.sql`
      SELECT member."organizationId" AS "id", COUNT(*)::int AS "stale"
      FROM "ActivityItem" AS item
      JOIN "member" AS member ON member."id" = item."memberId"
      WHERE item."updatedAt" <= ${request.cutoff}::timestamp(3)
        AND ${STALE_ACTIVITY_ROW}
        ${after}
        ${scope}
      GROUP BY member."organizationId"
      ORDER BY member."organizationId"
      LIMIT ${MEDIA_PAGE_SIZE}
    `)
    .pipe(
      Effect.flatMap((rows) =>
        Schema.decodeUnknown(WorkspacesWithStaleRows)(rows).pipe(Effect.orDie),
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
