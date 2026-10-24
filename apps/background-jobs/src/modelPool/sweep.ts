import type { SweepPoolOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { refreshWorkspacePoolStatus } from "@reintersect/effect/services";
import { Array, Cause, Chunk, Clock, Duration, Effect, Exit, Option, Stream } from "effect";
import {
  POOL_LAPSE_NOTICE_LOOKBACK,
  POOL_SWEEP_CONCURRENCY,
  POOL_SWEEP_PAGE_SIZE,
} from "./config.ts";
import { noticePoolLapses } from "./lapses.ts";

const sweepPool = Effect.fn("modelPool.sweepPool")(function* ({
  organizationId,
  since,
}: SweepPoolOptions) {
  const status = yield* refreshWorkspacePoolStatus(organizationId);
  const notices = yield* noticePoolLapses({ organizationId, since });

  return { statusChanged: status.changed, notices };
});

export const sweepWorkspaceModelPools = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const since = new Date(now - Duration.toMillis(POOL_LAPSE_NOTICE_LOOKBACK));
  const exits = yield* Stream.paginateChunkEffect(Option.none<string>(), (cursor) =>
    db.organization
      .findMany({
        where: {
          OR: [{ workspaceModelAccounts: { some: {} } }, { workspaceModelShares: { some: {} } }],
          ...Option.match(cursor, {
            onNone: () => ({}),
            onSome: (after) => ({ id: { gt: after } }),
          }),
        },
        orderBy: { id: "asc" },
        take: POOL_SWEEP_PAGE_SIZE,
        select: { id: true },
      })
      .pipe(
        Effect.map(
          (rows) =>
            [
              Chunk.fromIterable(rows),
              rows.length < POOL_SWEEP_PAGE_SIZE
                ? Option.none()
                : Option.map(Array.last(rows), ({ id }) => Option.some(id)),
            ] as const,
        ),
      ),
  ).pipe(
    Stream.mapEffect(
      ({ id: organizationId }) =>
        sweepPool({ organizationId, since }).pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to sweep a workspace model pool", { organizationId, cause }),
          ),
          Effect.exit,
        ),
      { concurrency: POOL_SWEEP_CONCURRENCY },
    ),
    Stream.runCollect,
  );

  const outcomes = Array.filterMap(Chunk.toReadonlyArray(exits), (exit) =>
    Exit.match(exit, { onFailure: () => Option.none(), onSuccess: Option.some }),
  );
  const causes = Array.getSomes(Array.map(Chunk.toReadonlyArray(exits), Exit.causeOption));

  yield* Effect.annotateCurrentSpan({
    "model_pool.workspaces": Chunk.size(exits),
    "model_pool.status_changes": Array.length(Array.filter(outcomes, (each) => each.statusChanged)),
    "model_pool.lapse_notices": Array.reduce(outcomes, 0, (total, each) => total + each.notices),
    "model_pool.failures": causes.length,
  });

  if (causes.length === 0) return;

  return yield* Effect.failCause(causes.reduce(Cause.parallel));
}).pipe(Effect.withSpan("modelPool.sweep"));
