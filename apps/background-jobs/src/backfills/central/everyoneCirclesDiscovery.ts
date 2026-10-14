import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const GENERAL_CIRCLE_SLUG = "general";

export const discoverEveryoneCircles = Effect.fn("backfills.everyoneCircles.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const workspaces = yield* db.organization.findMany({
    where: {
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      createdAt: { lte: request.cutoff },
      AND: [{ id: workspaceFilter(request.scope) }],
    },
    select: { id: true },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });
  const circles = yield* db.team.findMany({
    where: {
      orgId: { in: Array.map(workspaces, ({ id }) => id) },
      OR: [
        { joinPolicy: "everyone" },
        { slug: GENERAL_CIRCLE_SLUG, visibility: "public", createdAt: { lte: request.cutoff } },
      ],
    },
    select: { orgId: true },
  });

  const withCircle = HashSet.fromIterable(Array.map(circles, ({ orgId }) => orgId));

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(workspaces, ({ id }) => ({
      kind: "workspace",
      id,
      workspaceIds: [id],
      attributes: {
        ...(HashSet.has(withCircle, id) ? {} : { skipReason: "no_public_general_circle" }),
      },
    })),
  });
});
