import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const WorkspacesMissingPresence = Schema.Array(
  Schema.Struct({ id: Schema.String, missing: Schema.Number }),
);

export const discoverWorkspacesMissingPresence = Effect.fn("backfills.memberPresence.discover")(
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
        SELECT person."organizationId" AS "id", COUNT(*)::int AS "missing"
        FROM "member" AS person
        WHERE person."createdAt" <= ${request.cutoff}::timestamp(3)
          AND NOT EXISTS (
            SELECT 1 FROM "MemberPresence" AS presence WHERE presence."id" = person."id"
          )
          AND (
            person."presenceOverride" IS NOT NULL
            OR person."presenceOverrideUntil" IS NOT NULL
            OR person."customStatusEmoji" IS NOT NULL
            OR person."customStatusText" IS NOT NULL
            OR person."customStatusUntil" IS NOT NULL
            OR person."inCallSince" IS NOT NULL
          )
          ${after}
          ${scope}
        GROUP BY person."organizationId"
        ORDER BY person."organizationId"
        LIMIT ${MEDIA_PAGE_SIZE}
      `)
      .pipe(
        Effect.flatMap((rows) =>
          Schema.decodeUnknown(WorkspacesMissingPresence)(rows).pipe(Effect.orDie),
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
