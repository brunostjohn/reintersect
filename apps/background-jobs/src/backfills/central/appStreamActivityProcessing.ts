import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { ensureAppStreamActivityMany } from "@reintersect/database/turnState";
import { Effect } from "effect";
import { ENSURE_ROWS_PER_STEP, ensureWorkspaceRowsStep } from "./ensureRowsStep";

export const processWorkspaceAppStreamActivity = Effect.fn("backfills.appStreamActivity.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    return yield* ensureWorkspaceRowsStep({
      request,
      page: ({ organizationId, cutoff, afterId }) =>
        db.appStream.findMany({
          where: {
            team: { orgId: organizationId },
            activity: null,
            createdAt: { lte: cutoff },
            id: afterId,
          },
          select: { id: true },
          orderBy: { id: "asc" },
          take: ENSURE_ROWS_PER_STEP,
        }),
      ensure: ensureAppStreamActivityMany,
    });
  },
);
