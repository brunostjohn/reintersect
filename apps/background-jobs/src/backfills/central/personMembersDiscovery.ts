import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const WorkspacesMissingPersons = Schema.Array(
  Schema.Struct({ id: Schema.String, missing: Schema.Number }),
);

export const discoverWorkspacesMissingPersons = Effect.fn("backfills.personMembers.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const after = request.cursor?.after
      ? Prisma.sql`AND teammate."organizationId" > ${request.cursor.after}`
      : Prisma.empty;
    const scope =
      request.scope.kind === "all"
        ? Prisma.empty
        : Prisma.sql`AND teammate."organizationId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
    const workspaces = yield* db
      .$queryRaw(Prisma.sql`
        SELECT teammate."organizationId" AS "id", COUNT(*)::int AS "missing"
        FROM "member" AS teammate
        WHERE teammate."createdAt" <= ${request.cutoff}::timestamp(3)
          AND NOT EXISTS (
            SELECT 1 FROM "Person" AS person WHERE person."memberId" = teammate."id"
          )
          ${after}
          ${scope}
        GROUP BY teammate."organizationId"
        ORDER BY teammate."organizationId"
        LIMIT ${MEDIA_PAGE_SIZE}
      `)
      .pipe(
        Effect.flatMap((rows) =>
          Schema.decodeUnknown(WorkspacesMissingPersons)(rows).pipe(Effect.orDie),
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
