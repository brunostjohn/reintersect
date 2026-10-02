import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const discoverAgentTranscripts = Effect.fn("backfills.agentTranscripts.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const rows = yield* db.memberAgentConversationAssistantMessage.findMany({
    where: {
      schemaVersion: 1,
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      createdAt: { lte: request.cutoff },
      conversation: { organizationId: workspaceFilter(request.scope) },
    },
    select: {
      id: true,
      conversation: { select: { organizationId: true } },
      event: { select: { id: true } },
    },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(rows, ({ id, conversation, event }) => ({
      kind: "message",
      id,
      workspaceIds: [conversation.organizationId],
      attributes: { ...(event === null ? { skipReason: "missing_turn_event" } : {}) },
    })),
  });
});
