import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { ensureTeamMemberReadStateMany } from "@reintersect/database/turnState";
import { Effect } from "effect";
import { ENSURE_ROWS_PER_STEP, ensureWorkspaceRowsStep } from "./ensureRowsStep";

export const processWorkspaceTeamMemberReadState = Effect.fn(
  "backfills.teamMemberReadState.process",
)(function* (request: ProcessBackfillOptions) {
  const db = yield* PrismaService;

  return yield* ensureWorkspaceRowsStep({
    request,
    page: ({ organizationId, cutoff, afterId }) =>
      db.teamMember.findMany({
        where: {
          team: { orgId: organizationId },
          readState: null,
          createdAt: { lte: cutoff },
          id: afterId,
        },
        select: { id: true },
        orderBy: { id: "asc" },
        take: ENSURE_ROWS_PER_STEP,
      }),
    ensure: ensureTeamMemberReadStateMany,
  });
});
