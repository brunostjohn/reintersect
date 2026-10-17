import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { ensurePostCountsMany } from "@reintersect/database/turnState";
import { Array, Effect, Option } from "effect";
import {
  decodeEnsureRowsCheckpoint,
  ENSURE_ROWS_PER_STEP,
  ensureRowsOutcome,
} from "./ensureRowsStep";
import { workspaceFilter } from "./mediaDiscovery";

export const processCirclePostCounts = Effect.fn("backfills.postCounts.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("teamId", request.target.id);

  const checkpoint = yield* decodeEnsureRowsCheckpoint(request.checkpoint);
  const circle = yield* db.team
    .findFirst({
      where: { id: request.target.id, orgId: workspaceFilter(request.scope) },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(circle)) {
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
  }

  const ids = yield* db.teamMessageBoardPost
    .findMany({
      where: {
        teamId: circle.value.id,
        counts: null,
        createdAt: { lte: request.cutoff },
        id: checkpoint.after === null ? undefined : { gt: checkpoint.after },
      },
      select: { id: true },
      orderBy: { id: "asc" },
      take: ENSURE_ROWS_PER_STEP,
    })
    .pipe(Effect.map(Array.map(({ id }) => id)));
  const created = yield* ensurePostCountsMany(ids);

  return ensureRowsOutcome({ checkpoint, ids, created });
});
