import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const discoverSubagentConversations = Effect.fn("backfills.subagentConversations.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const rows = yield* db.memberAgentConversationTask.findMany({
      where: {
        kind: "Subagent",
        subagentConversationId: null,
        partChunks: { some: {} },
        id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
        createdAt: { lte: request.cutoff },
        conversation: { organizationId: workspaceFilter(request.scope) },
      },
      select: { id: true, state: true, conversation: { select: { organizationId: true } } },
      orderBy: { id: "asc" },
      take: MEDIA_PAGE_SIZE,
    });

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(rows, ({ id, state, conversation }) => ({
        kind: "task",
        id,
        workspaceIds: [conversation.organizationId],
        attributes: { ...(state === "Running" ? { skipReason: "still_running" } : {}) },
      })),
    });
  },
);
