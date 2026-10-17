import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { ensureConversationStateMany } from "@reintersect/database/turnState";
import { Effect } from "effect";
import { ENSURE_ROWS_PER_STEP, ensureWorkspaceRowsStep } from "./ensureRowsStep";

export const processWorkspaceConversationState = Effect.fn(
  "backfills.agentConversationState.process",
)(function* (request: ProcessBackfillOptions) {
  const db = yield* PrismaService;

  return yield* ensureWorkspaceRowsStep({
    request,
    page: ({ organizationId, cutoff, afterId }) =>
      db.memberAgentConversation.findMany({
        where: { organizationId, state: null, createdAt: { lte: cutoff }, id: afterId },
        select: { id: true },
        orderBy: { id: "asc" },
        take: ENSURE_ROWS_PER_STEP,
      }),
    ensure: ensureConversationStateMany,
  });
});
