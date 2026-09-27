import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, HashMap, Option, Schema } from "effect";
import { AgentMemoryParametersSchema } from "./memory";
import { getRun } from "./persistence";

const TOTALS_SQL = `SELECT workspace."organizationId",
  COUNT(*) FILTER (WHERE "status" = 'failed')::float8 AS "failed",
  COUNT(*) FILTER (WHERE "status" = 'succeeded' AND "target"->>'kind' = 'conversation')::float8 AS "conversations",
  COUNT(*) FILTER (WHERE "status" = 'succeeded' AND "target"->>'kind' = 'decision')::float8 AS "decisions",
  COUNT(*) FILTER (WHERE "status" = 'succeeded' AND "target"->>'kind' = 'post')::float8 AS "posts",
  COALESCE(SUM(("metrics"->>'added')::float8) FILTER (WHERE "status" = 'succeeded'), 0) AS "added",
  COALESCE(SUM(("metrics"->>'superseded')::float8) FILTER (WHERE "status" = 'succeeded'), 0) AS "superseded",
  COALESCE(SUM(("metrics"->>'skippedDuplicate')::float8) FILTER (WHERE "status" = 'succeeded'), 0) AS "skippedDuplicate",
  COALESCE(SUM(("metrics"->>'droppedInvalid')::float8) FILTER (WHERE "status" = 'succeeded'), 0) AS "droppedInvalid"
FROM "BackfillRunItem"
CROSS JOIN LATERAL unnest("workspaceIds") AS workspace("organizationId")
WHERE "runId" = $1
GROUP BY workspace."organizationId"`;

const TotalsSchema = Schema.Struct({
  organizationId: Schema.String,
  failed: Schema.NonNegativeInt,
  conversations: Schema.NonNegativeInt,
  decisions: Schema.NonNegativeInt,
  posts: Schema.NonNegativeInt,
  added: Schema.NonNegativeInt,
  superseded: Schema.NonNegativeInt,
  skippedDuplicate: Schema.NonNegativeInt,
  droppedInvalid: Schema.NonNegativeInt,
});

const EMPTY_TOTALS = {
  failed: 0,
  conversations: 0,
  decisions: 0,
  posts: 0,
  added: 0,
  superseded: 0,
  skippedDuplicate: 0,
  droppedInvalid: 0,
};

export const captureBackfillCompletion = Effect.fn("backfill.captureCompletion")(
  function* (runId: string) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const run = yield* getRun(runId);

    if (run.definitionId !== "agent-memory" || run.mode !== "execute" || run.finishedAt === null)
      return;
    if (run.status !== "completed" && run.status !== "completed_with_errors") return;

    const parameters = yield* Schema.decodeUnknown(AgentMemoryParametersSchema)(run.parameters);
    const rows = yield* db
      .$queryRawUnsafe(TOTALS_SQL, runId)
      .pipe(Effect.flatMap(Schema.decodeUnknown(Schema.Array(TotalsSchema))));
    const byWorkspace = HashMap.fromIterable(rows.map((row) => [row.organizationId, row] as const));
    const workspaces = yield* db.organization.findMany({
      where: {
        ...(run.scopeKind === "all"
          ? { createdAt: { lte: run.cutoff } }
          : { id: { in: run.workspaceIds } }),
      },
      select: {
        id: true,
        members: {
          where: { role: "owner", deactivated: false },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: 1,
          select: { id: true, userId: true },
        },
      },
    });
    const durationMs = Math.max(
      0,
      run.finishedAt.getTime() - (run.startedAt ?? run.createdAt).getTime(),
    );

    yield* Effect.forEach(
      workspaces,
      (workspace) => {
        const totals = Option.getOrElse(HashMap.get(byWorkspace, workspace.id), () => EMPTY_TOTALS);

        return Option.match(Option.fromNullable(workspace.members[0]), {
          onNone: () => Effect.void,
          onSome: (owner) =>
            analytics
              .forSubject({
                memberId: owner.id,
                orgId: workspace.id,
                userId: owner.userId,
              })
              .capture("agent_memory_backfill_completed", {
                $insert_id: `memory-backfill-${run.id}-${workspace.id}`,
                target_workspace_id: workspace.id,
                backfill_run_id: run.id,
                include_posts: parameters.includePosts,
                dry_run: false,
                conversations_processed: totals.conversations,
                failed: totals.failed,
                posts_processed: totals.posts,
                decisions_mirrored: totals.decisions,
                added: totals.added,
                superseded: totals.superseded,
                skipped_duplicate: totals.skippedDuplicate,
                dropped_invalid: totals.droppedInvalid,
                duration_ms: durationMs,
              }),
        });
      },
      { concurrency: 1, discard: true },
    );
  },
  (effect, runId) =>
    effect.pipe(
      Effect.catchAllCause(() =>
        Effect.logWarning("Could not capture completed backfill analytics", { runId }),
      ),
    ),
);
