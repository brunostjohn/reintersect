import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const discoverAppStreamLog = Effect.fn("backfills.appStreamLog.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const streams = yield* db.appStream.findMany({
    where: {
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      createdAt: { lte: request.cutoff },
      team: { orgId: workspaceFilter(request.scope) },
    },
    select: {
      id: true,
      team: { select: { orgId: true } },
      _count: {
        select: { conversations: { where: { createdAt: { lte: request.cutoff } } } },
      },
    },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(streams, ({ id, team, _count }) => ({
      kind: "appStream",
      id,
      workspaceIds: [team.orgId],
      attributes: {
        conversations: _count.conversations,
        ...(_count.conversations === 0 ? { skipReason: "no_conversations" } : {}),
      },
    })),
  });
});
