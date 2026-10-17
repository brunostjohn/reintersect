import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage } from "./mediaDiscovery";

const WorkspacesMissingConversationState = Schema.Array(
  Schema.Struct({ id: Schema.String, missing: Schema.Number }),
);

export const discoverWorkspacesMissingConversationState = Effect.fn(
  "backfills.agentConversationState.discover",
)(function* (request: DiscoverBackfillOptions) {
  const db = yield* PrismaService;

  const after = request.cursor?.after
    ? Prisma.sql`AND conversation."organizationId" > ${request.cursor.after}`
    : Prisma.empty;
  const scope =
    request.scope.kind === "all"
      ? Prisma.empty
      : Prisma.sql`AND conversation."organizationId" = ANY(${[...request.scope.workspaceIds]}::text[])`;
  const workspaces = yield* db
    .$queryRaw(Prisma.sql`
      SELECT conversation."organizationId" AS "id", COUNT(*)::int AS "missing"
      FROM "MemberAgentConversation" AS conversation
      WHERE conversation."createdAt" <= ${request.cutoff}::timestamp(3)
        AND NOT EXISTS (
          SELECT 1
          FROM "MemberAgentConversationState" AS state
          WHERE state."id" = conversation."id"
        )
        ${after}
        ${scope}
      GROUP BY conversation."organizationId"
      ORDER BY conversation."organizationId"
      LIMIT ${MEDIA_PAGE_SIZE}
    `)
    .pipe(
      Effect.flatMap((rows) =>
        Schema.decodeUnknown(WorkspacesMissingConversationState)(rows).pipe(Effect.orDie),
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
});
