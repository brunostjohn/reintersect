import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const SWEPT_FROM_PHASES = ["done", "decided"] as const;

export const discoverSweptCircles = Effect.fn("backfills.quietSweepRestore.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const circles = yield* db.team.findMany({
    where: {
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      orgId: workspaceFilter(request.scope),
      cardStatusChanges: {
        some: {
          toPhase: "quiet",
          cause: "quiet_sweep",
          fromPhase: { in: [...SWEPT_FROM_PHASES] },
          createdAt: { lte: request.cutoff },
        },
      },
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
});
