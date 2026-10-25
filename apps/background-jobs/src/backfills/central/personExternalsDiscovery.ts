import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const WorkspacesMissingExternals = Schema.Array(
  Schema.Struct({ id: Schema.String, missing: Schema.Number }),
);

export const discoverWorkspacesMissingExternals = Effect.fn("backfills.personExternals.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const after = request.cursor?.after
      ? Prisma.sql`AND unlinked."organizationId" > ${request.cursor.after}`
      : Prisma.empty;
    const scope =
      request.scope.kind === "all"
        ? Prisma.empty
        : Prisma.sql`AND unlinked."organizationId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
    const workspaces = yield* db
      .$queryRaw(Prisma.sql`
        SELECT unlinked."organizationId" AS "id", COUNT(*)::int AS "missing"
        FROM (
          SELECT call."organizationId"
          FROM "CallParticipant" AS participant
          JOIN "Call" AS call ON call."id" = participant."callId"
          WHERE participant."kind" = 'guest'
            AND participant."personId" IS NULL
            AND participant."guestEmail" IS NOT NULL
            AND participant."createdAt" <= ${request.cutoff}::timestamp(3)
          UNION ALL
          SELECT contact."organizationId"
          FROM "CallCounterpartContact" AS contact
          WHERE contact."personId" IS NULL
            AND contact."createdAt" <= ${request.cutoff}::timestamp(3)
          UNION ALL
          SELECT chat_import."organizationId"
          FROM "Actor" AS actor
          JOIN "ChatImportPerson" AS imported ON imported."actorId" = actor."id"
          JOIN "ChatImport" AS chat_import ON chat_import."id" = imported."importId"
          WHERE actor."kind" = 'imported'
            AND actor."personId" IS NULL
            AND actor."createdAt" <= ${request.cutoff}::timestamp(3)
          UNION ALL
          SELECT host."organizationId"
          FROM "Actor" AS actor
          JOIN "TeamConnectionPeer" AS source ON source."id" = actor."sourcePeerId"
          JOIN "TeamConnectionPeer" AS host
            ON host."connectionId" = source."connectionId"
            AND host."kind" = 'reintersect'
            AND host."organizationId" IS NOT NULL
            AND host."organizationId" IS DISTINCT FROM source."organizationId"
          WHERE actor."kind" = 'external'
            AND actor."personId" IS NULL
            AND actor."createdAt" <= ${request.cutoff}::timestamp(3)
        ) AS unlinked
        WHERE TRUE
          ${after}
          ${scope}
        GROUP BY unlinked."organizationId"
        ORDER BY unlinked."organizationId"
        LIMIT ${MEDIA_PAGE_SIZE}
      `)
      .pipe(
        Effect.flatMap((rows) =>
          Schema.decodeUnknown(WorkspacesMissingExternals)(rows).pipe(Effect.orDie),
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
