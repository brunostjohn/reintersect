import { PrismaService } from "@reintersect/database";
import { cancelNeverJoined } from "@reintersect/effect/calls";
import { Array, Clock, Effect, Option } from "effect";
import { reconcileLiveCall } from "#calls/reconcile/liveCall";
import {
  countRecentlyClosedCalls,
  deleteOrphanRooms,
  findAbandonedCalls,
  findStuckProcessing,
  RECONCILE_BATCH_SIZE,
  resumeStuckProcessing,
} from "#calls/reconcile/sweeps";
import { RECONCILABLE_CALL_SELECT } from "#calls/reconcile/types";
import { ReconcileCallsDefinition } from "#jobDefinitions/reconcileCalls";
import { implementJob } from "#lib/jobs/index";

const isolated =
  (callId: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.map(Option.some),
      Effect.tapErrorCause((cause) =>
        Effect.logWarning("Failed to reconcile a call", cause).pipe(
          Effect.annotateLogs({ callId }),
        ),
      ),
      Effect.orElseSucceed(() => Option.none<A>()),
    );

export const ReconcileCalls = implementJob(ReconcileCallsDefinition, {
  run: Effect.fn("ReconcileCallsJob.run")(function* () {
    const db = yield* PrismaService;

    const nowMs = yield* Clock.currentTimeMillis;
    const live = yield* db.call.findMany({
      where: { status: "live" },
      select: RECONCILABLE_CALL_SELECT,
      orderBy: { startedAt: "asc" },
      take: RECONCILE_BATCH_SIZE,
    });
    const abandoned = yield* findAbandonedCalls(nowMs);
    const stuck = yield* findStuckProcessing(nowMs);
    const recentlyClosed = yield* countRecentlyClosedCalls(nowMs);

    if (live.length + abandoned.length + stuck.length + recentlyClosed === 0) return;

    const liveOutcomes = yield* Effect.forEach(
      live,
      (call) => reconcileLiveCall({ call, nowMs }).pipe(isolated(call.id)),
      { concurrency: 4 },
    );
    const cancelled = yield* Effect.forEach(
      abandoned,
      ({ id }) => cancelNeverJoined({ callId: id, nowMs }).pipe(isolated(id)),
      { concurrency: 2 },
    );
    const resumed = yield* Effect.forEach(
      stuck,
      (call) => resumeStuckProcessing(call).pipe(isolated(call.id)),
      { concurrency: 2 },
    );
    const orphanRoomCount = yield* deleteOrphanRooms;
    const outcomes = Array.getSomes(liveOutcomes);

    yield* Effect.logInfo("Reconciled calls", {
      liveCount: live.length,
      endedCount: Array.filter(outcomes, (outcome) => outcome === "ended").length,
      skippedCount: Array.filter(outcomes, (outcome) => outcome === "skipped").length,
      failedCount: live.length - outcomes.length,
      cancelledCount: Array.filter(Array.getSomes(cancelled), ({ claimed }) => claimed).length,
      resumedCount: Array.getSomes(resumed).length,
      orphanRoomCount,
    });
  }),
});
