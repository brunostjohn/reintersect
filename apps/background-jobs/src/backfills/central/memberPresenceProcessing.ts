import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { ensureMemberPresenceMany } from "@reintersect/database/turnState";
import { Effect } from "effect";
import { ENSURE_ROWS_PER_STEP, ensureWorkspaceRowsStep } from "./ensureRowsStep";

export const processWorkspaceMemberPresence = Effect.fn("backfills.memberPresence.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    return yield* ensureWorkspaceRowsStep({
      request,
      page: ({ organizationId, cutoff, afterId }) =>
        db.member.findMany({
          where: {
            organizationId,
            presence: null,
            createdAt: { lte: cutoff },
            id: afterId,
            OR: [
              { legacyPresenceOverride: { not: null } },
              { legacyPresenceOverrideUntil: { not: null } },
              { legacyCustomStatusEmoji: { not: null } },
              { legacyCustomStatusText: { not: null } },
              { legacyCustomStatusUntil: { not: null } },
              { legacyInCallSince: { not: null } },
            ],
          },
          select: { id: true },
          orderBy: { id: "asc" },
          take: ENSURE_ROWS_PER_STEP,
        }),
      ensure: ensureMemberPresenceMany,
    });
  },
);
