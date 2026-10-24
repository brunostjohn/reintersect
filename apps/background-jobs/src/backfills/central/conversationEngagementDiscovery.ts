import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const discoverEngagementCircles = Effect.fn("backfills.conversationEngagement.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const circles = yield* db.team.findMany({
      where: {
        id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
        kind: "chat",
        orgId: workspaceFilter(request.scope),
        conversationCards: { some: { createdAt: { lte: request.cutoff } } },
      },
      select: { id: true, orgId: true },
      orderBy: { id: "asc" },
      take: MEDIA_PAGE_SIZE,
    });

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(circles, ({ id, orgId }) => ({
        kind: "circle",
        id,
        workspaceIds: [orgId],
        attributes: {},
      })),
    });
  },
);
