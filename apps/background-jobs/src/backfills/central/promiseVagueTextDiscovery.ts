import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const discoverOpenPromiseWorkspaces = Effect.fn("backfills.promiseVagueText.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const workspaces = yield* db.memberPromise.findMany({
      where: {
        status: "open",
        createdAt: { lte: request.cutoff },
        AND: [
          { organizationId: workspaceFilter(request.scope) },
          { organizationId: request.cursor?.after ? { gt: request.cursor.after } : undefined },
        ],
      },
      distinct: ["organizationId"],
      select: { organizationId: true },
      orderBy: { organizationId: "asc" },
      take: MEDIA_PAGE_SIZE,
    });

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(workspaces, ({ organizationId }) => ({
        kind: "workspace",
        id: organizationId,
        workspaceIds: [organizationId],
        attributes: {},
      })),
    });
  },
);
