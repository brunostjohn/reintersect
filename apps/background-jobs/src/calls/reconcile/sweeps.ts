import type { StuckProcessingCall } from "./types";
import { PrismaService } from "@reintersect/database";
import { CALL_NEVER_JOINED_MS, deleteRoomBestEffort } from "@reintersect/effect/calls";
import { LiveKit } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, pipe } from "effect";
import { invalidateSharedPublicRecap } from "#calls/publicRecapInvalidation";
import { CallScheduling } from "#calls/scheduling";

export const RECONCILE_BATCH_SIZE = 100;

const STUCK_PROCESSING_MS = 20 * 60_000;

const ORPHAN_ROOM_WINDOW_MS = 60 * 60_000;

const CALL_ROOM_PREFIX = "call_";

const MINUTE_MS = 60_000;

const MIN_SCHEDULED_WINDOW_MINUTES = 30;

const SCHEDULED_NO_SHOW_GRACE_MS = 60 * MINUTE_MS;

const scheduledNoShowAtMs = (call: { scheduledFor: Date; durationMinutes: number | null }) =>
  call.scheduledFor.getTime() +
  Math.max(call.durationMinutes ?? MIN_SCHEDULED_WINDOW_MINUTES, MIN_SCHEDULED_WINDOW_MINUTES) *
    MINUTE_MS +
  SCHEDULED_NO_SHOW_GRACE_MS;

export const findAbandonedCalls = Effect.fn("calls.reconcile.findAbandonedCalls")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const instant = yield* db.call.findMany({
    where: {
      status: "scheduled",
      scheduledFor: null,
      startedAt: null,
      createdAt: { lt: new Date(nowMs - CALL_NEVER_JOINED_MS) },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: RECONCILE_BATCH_SIZE,
  });
  const scheduled = yield* db.call.findMany({
    where: {
      status: "scheduled",
      startedAt: null,
      scheduledFor: {
        lt: new Date(nowMs - MIN_SCHEDULED_WINDOW_MINUTES * MINUTE_MS - SCHEDULED_NO_SHOW_GRACE_MS),
      },
    },
    select: { id: true, scheduledFor: true, durationMinutes: true },
    orderBy: { scheduledFor: "asc" },
    take: RECONCILE_BATCH_SIZE,
  });
  const noShows = Array.filterMap(scheduled, ({ id, scheduledFor, durationMinutes }) =>
    Option.fromNullable(scheduledFor).pipe(
      Option.filter((at) => scheduledNoShowAtMs({ scheduledFor: at, durationMinutes }) < nowMs),
      Option.as({ id }),
    ),
  );

  return Array.appendAll(instant, noShows);
});

export const findStuckProcessing = Effect.fn("calls.reconcile.findStuckProcessing")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  return yield* db.call.findMany({
    where: {
      status: "ended",
      processingStatus: { in: ["transcribing", "summarizing"] },
      updatedAt: { lt: new Date(nowMs - STUCK_PROCESSING_MS) },
    },
    select: { id: true, processingStatus: true },
    orderBy: { updatedAt: "asc" },
    take: RECONCILE_BATCH_SIZE,
  });
});

export const resumeStuckProcessing = Effect.fn("calls.reconcile.resumeStuckProcessing")(function* (
  call: StuckProcessingCall,
) {
  const db = yield* PrismaService;
  const scheduling = yield* CallScheduling;

  const bumped = yield* db.call.updateManyAndReturn({
    where: { id: call.id, processingStatus: call.processingStatus },
    data: { processingAttempt: { increment: 1 } },
    select: { processingAttempt: true, transcriptVersion: true },
  });

  yield* Option.match(Array.head(bumped), {
    onNone: () => Effect.void,
    onSome: ({ processingAttempt, transcriptVersion }) =>
      Match.value(call.processingStatus).pipe(
        Match.when("summarizing", () =>
          scheduling.scheduleSummarize({ callId: call.id, transcriptVersion, processingAttempt }),
        ),
        Match.orElse(() =>
          scheduling.scheduleFinalize({
            callId: call.id,
            attempt: 0,
            processingAttempt,
            delayMs: 0,
          }),
        ),
        Effect.zipRight(invalidateSharedPublicRecap(call.id)),
      ),
  });
});

export const countRecentlyClosedCalls = Effect.fn("calls.reconcile.countRecentlyClosedCalls")(
  function* (nowMs: number) {
    const db = yield* PrismaService;

    return yield* db.call.count({
      where: {
        status: { in: ["ended", "cancelled"] },
        endedAt: { gte: new Date(nowMs - ORPHAN_ROOM_WINDOW_MS) },
      },
    });
  },
);

export const deleteOrphanRooms = Effect.gen(function* () {
  const db = yield* PrismaService;
  const liveKit = yield* LiveKit;

  const rooms = yield* liveKit.listRooms().pipe(
    Effect.map(Option.some),
    Effect.catchTag("LiveKitError", (error) =>
      Effect.logWarning("Could not list call rooms", { code: error.code }).pipe(
        Effect.as(Option.none()),
      ),
    ),
  );
  const names = pipe(
    Option.getOrElse(rooms, () => []),
    Array.map(({ name }) => name),
    Array.filter((name) => name.startsWith(CALL_ROOM_PREFIX)),
  );

  if (names.length === 0) return 0;

  const orphans = yield* db.call.findMany({
    where: { roomName: { in: names }, status: { in: ["ended", "cancelled"] } },
    select: { roomName: true },
  });

  yield* Effect.forEach(orphans, ({ roomName }) => deleteRoomBestEffort(roomName), {
    concurrency: 4,
    discard: true,
  });

  return orphans.length;
}).pipe(Effect.withSpan("calls.reconcile.deleteOrphanRooms"));
