import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const discoverCircleChatSurfaces = Effect.fn("backfills.circleChatSurfaces.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const circles = yield* db.team.findMany({
      where: {
        id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
        createdAt: { lte: request.cutoff },
        orgId: workspaceFilter(request.scope),
      },
      select: {
        id: true,
        orgId: true,
        _count: {
          select: {
            posts: {
              where: {
                createdAt: { lte: request.cutoff },
                fromChat: false,
                mergedIntoPostId: null,
                OR: [{ appStreamId: null }, { promotedAt: { not: null } }],
              },
            },
          },
        },
      },
      orderBy: { id: "asc" },
      take: MEDIA_PAGE_SIZE,
    });

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(circles, ({ id, orgId, _count }) => ({
        kind: "circle",
        id,
        workspaceIds: [orgId],
        attributes: {
          conversations: _count.posts,
          ...(_count.posts === 0 ? { skipReason: "no_conversations" } : {}),
        },
      })),
    });
  },
);
