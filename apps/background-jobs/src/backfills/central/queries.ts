import type { ListBackfillItemsSchema, ListBackfillRunsSchema } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Record, Schema } from "effect";
import { availableActions } from "./control";
import { getRun, runContext } from "./persistence";
import { BackfillTargetSchema } from "./types";

const pagination = ({
  after,
  limit,
}: Pick<typeof ListBackfillRunsSchema.Type, "after" | "limit">) => ({
  take: limit + 1,
  ...(after ? { cursor: { id: after }, skip: 1 } : {}),
});

export const paginate = <A extends { readonly id: string }>(
  rows: ReadonlyArray<A>,
  limit: number,
) => ({
  items: rows.slice(0, limit),
  nextCursor: rows.length > limit ? rows[limit - 1].id : null,
});

const runSelect = {
  id: true,
  definitionId: true,
  definitionVersion: true,
  mode: true,
  status: true,
  scopeKind: true,
  workspaceIds: true,
  requestedBy: true,
  note: true,
  createdAt: true,
  startedAt: true,
  finishedAt: true,
  retryOfId: true,
  discoveryComplete: true,
  errorCode: true,
} as const;

export const listRuns = Effect.fn("backfill.listRuns")(function* (
  request: Schema.Schema.Type<typeof ListBackfillRunsSchema>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.backfillRun.findMany({
    where: {
      definitionId: request.backfillId,
      mode: request.mode,
      status: request.status,
      ...(request.workspaceId
        ? { OR: [{ scopeKind: "all" }, { workspaceIds: { has: request.workspaceId } }] }
        : {}),
    },
    select: runSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...pagination(request),
  });
  return paginate(rows, request.limit);
});

export const listRunItems = Effect.fn("backfill.listItems")(function* (
  request: Schema.Schema.Type<typeof ListBackfillItemsSchema>,
) {
  const db = yield* PrismaService;

  yield* getRun(request.runId);
  const rows = yield* db.backfillRunItem.findMany({
    where: {
      runId: request.runId,
      status: request.status,
      ...(request.workspaceId ? { workspaceIds: { has: request.workspaceId } } : {}),
    },
    orderBy: { id: "asc" },
    ...pagination(request),
  });
  const items = yield* Effect.forEach(rows, (row) =>
    Schema.decodeUnknown(BackfillTargetSchema)(row.target).pipe(
      Effect.map((target) => ({
        id: row.id,
        key: row.key,
        target: { kind: target.kind, id: target.id, workspaceIds: target.workspaceIds },
        status: row.status,
        attempt: row.attempt,
        metrics: row.metrics,
        errorCode: row.errorCode,
        errorMessage: row.errorMessage,
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
      })),
    ),
  );
  return paginate(items, request.limit);
});

const emptyCounts = {
  pending: 0,
  running: 0,
  waiting: 0,
  succeeded: 0,
  skipped: 0,
  failed: 0,
  cancelled: 0,
};

export const getRunSummary = Effect.fn("backfill.summary")(function* (runId: string) {
  const db = yield* PrismaService;

  const run = yield* getRun(runId);
  const groups = yield* db.backfillRunItem.groupBy({
    by: ["status", "workspaceIds"],
    where: { runId },
    _count: { _all: true },
  });
  const counts = Array.reduce(
    groups,
    emptyCounts as Readonly<Record<string, number>>,
    (totals, group) => ({
      ...totals,
      [group.status]: (totals[group.status] ?? 0) + group._count._all,
    }),
  );
  const workspaces = Array.reduce(
    groups,
    {} as Readonly<Record<string, Readonly<Record<string, number>>>>,
    (totals, group) =>
      Array.reduce(group.workspaceIds, totals, (current, workspaceId) => ({
        ...current,
        [workspaceId]: {
          ...current[workspaceId],
          [group.status]: (current[workspaceId]?.[group.status] ?? 0) + group._count._all,
        },
      })),
  );
  const events = yield* db.backfillRunEvent.findMany({
    where: { runId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
  });

  return {
    id: run.id,
    definitionId: run.definitionId,
    definitionVersion: run.definitionVersion,
    mode: run.mode,
    status: run.status,
    scope: (yield* runContext(run)).scope,
    parameters: run.parameters,
    cutoff: run.cutoff,
    limits: { concurrency: run.concurrency, itemsPerMinute: run.itemsPerMinute },
    discoveryComplete: run.discoveryComplete,
    total: run.discoveryComplete ? Object.values(counts).reduce((a, b) => a + b, 0) : null,
    counts,
    workspaces: Record.toEntries(workspaces).map(([workspaceId, values]) => ({
      workspaceId,
      counts: values,
    })),
    requestedBy: run.requestedBy,
    note: run.note,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    heartbeatAt: run.heartbeatAt,
    retryOfId: run.retryOfId,
    errorCode: run.errorCode,
    errorMessage: run.errorMessage,
    availableActions:
      counts.failed === 0
        ? availableActions(run.status, run.mode).filter((action) => action !== "retry_failed")
        : availableActions(run.status, run.mode),
    events,
  };
});

interface ListWorkspacesOptions {
  readonly search?: string;
  readonly after?: string;
  readonly limit: number;
}

export const listWorkspaces = Effect.fn("backfill.workspaces")(function* (
  request: ListWorkspacesOptions,
) {
  const db = yield* PrismaService;

  const rows = yield* db.organization.findMany({
    where: request.search
      ? {
          OR: [
            { name: { contains: request.search, mode: "insensitive" } },
            { slug: { contains: request.search, mode: "insensitive" } },
            { id: request.search },
          ],
        }
      : {},
    select: { id: true, name: true, slug: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    ...pagination(request),
  });
  return paginate(rows, request.limit);
});
