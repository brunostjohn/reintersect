import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const CirclesMissingPeeks = Schema.Array(
  Schema.Struct({ id: Schema.String, orgId: Schema.String, missing: Schema.Number }),
);

export const discoverCirclesMissingPeeks = Effect.fn("backfills.publicCirclePeekRows.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const after = request.cursor?.after
      ? Prisma.sql`AND circle."id" > ${request.cursor.after}`
      : Prisma.empty;
    const scope =
      request.scope.kind === "all"
        ? Prisma.empty
        : Prisma.sql`AND circle."orgId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
    const circles = yield* db
      .$queryRaw(Prisma.sql`
        SELECT circle."id", circle."orgId", COUNT(person."id")::int AS "missing"
        FROM "Team" AS circle
        JOIN "member" AS person
          ON person."organizationId" = circle."orgId"
          AND person."deactivated" = false
          AND person."createdAt" <= ${request.cutoff}::timestamp(3)
        WHERE circle."visibility" = 'public'
          AND circle."createdAt" <= ${request.cutoff}::timestamp(3)
          ${after}
          ${scope}
          AND NOT EXISTS (
            SELECT 1
            FROM "TeamMember" AS membership
            WHERE membership."teamId" = circle."id" AND membership."memberId" = person."id"
          )
        GROUP BY circle."id", circle."orgId"
        ORDER BY circle."id"
        LIMIT ${MEDIA_PAGE_SIZE}
      `)
      .pipe(
        Effect.flatMap((rows) =>
          Schema.decodeUnknown(CirclesMissingPeeks)(rows).pipe(Effect.orDie),
        ),
      );

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(circles, ({ id, orgId, missing }) => ({
        kind: "circle",
        id,
        workspaceIds: [orgId],
        attributes: { missing },
      })),
    });
  },
);
