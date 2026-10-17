import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const CirclesMissingPostCounts = Schema.Array(
  Schema.Struct({ id: Schema.String, orgId: Schema.String, missing: Schema.Number }),
);

export const discoverCirclesMissingPostCounts = Effect.fn("backfills.postCounts.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const after = request.cursor?.after
      ? Prisma.sql`AND post."teamId" > ${request.cursor.after}`
      : Prisma.empty;
    const scope =
      request.scope.kind === "all"
        ? Prisma.empty
        : Prisma.sql`AND circle."orgId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
    const circles = yield* db
      .$queryRaw(Prisma.sql`
        SELECT post."teamId" AS "id", circle."orgId", COUNT(*)::int AS "missing"
        FROM "TeamMessageBoardPost" AS post
        JOIN "Team" AS circle ON circle."id" = post."teamId"
        WHERE post."createdAt" <= ${request.cutoff}::timestamp(3)
          AND NOT EXISTS (
            SELECT 1 FROM "TeamMessageBoardPostCounts" AS counts WHERE counts."id" = post."id"
          )
          ${after}
          ${scope}
        GROUP BY post."teamId", circle."orgId"
        ORDER BY post."teamId"
        LIMIT ${MEDIA_PAGE_SIZE}
      `)
      .pipe(
        Effect.flatMap((rows) =>
          Schema.decodeUnknown(CirclesMissingPostCounts)(rows).pipe(Effect.orDie),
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
