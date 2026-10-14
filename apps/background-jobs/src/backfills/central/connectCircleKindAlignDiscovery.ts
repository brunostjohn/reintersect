import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const discoverConnectedCircleKinds = Effect.fn("backfills.connectCircleKindAlign.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const circles = yield* db.team.findMany({
      where: {
        id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
        createdAt: { lte: request.cutoff },
        orgId: workspaceFilter(request.scope),
        connectPeer: { is: { status: { in: [...CONNECT_LIVE_PEER_STATUSES] } } },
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
