import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Cause, Clock, Effect, Exit, Option } from "effect";
import { nextRoutineRunAt } from "#circleAgent/notepad/cadence";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  circleAgentRoutineSourceKey,
  isPastRoutineGrace,
  ROUTINE_RUN_JOB_OPTIONS,
  ROUTINE_SWEEP_BATCH_SIZE,
  ROUTINE_SWEEP_CONCURRENCY,
  routineLateMinutes,
  routineRunKey,
} from "./config.ts";

const DUE_ROUTINE_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  weekdays: true,
  monthDay: true,
  minuteOfDay: true,
  timeZone: true,
  nextRunAt: true,
} satisfies Prisma.CircleAgentRoutineSelect;

type DueRoutineRow = Prisma.CircleAgentRoutineGetPayload<{ select: typeof DUE_ROUTINE_SELECT }>;

interface SweepRoutineOptions {
  readonly routine: DueRoutineRow;
  readonly plannedAt: Date;
  readonly now: number;
}

const sweepRoutine = Effect.fn("circleAgent.routines.sweepRoutine")(function* ({
  routine,
  plannedAt,
  now,
}: SweepRoutineOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;

  const run = { routineId: routine.id, plannedAt: plannedAt.getTime() };
  const timing = { plannedAt: run.plannedAt, now };
  const missed = isPastRoutineGrace(timing);
  const nextRunAt = nextRoutineRunAt({ routine, after: new Date(Math.max(now, run.plannedAt)) });
  const claimed = yield* db.circleAgentRoutine.updateMany({
    where: { id: routine.id, status: "active", nextRunAt: plannedAt },
    data: { nextRunAt },
  });
  const releaseClaim = db.circleAgentRoutine.updateMany({
    where: { id: routine.id, nextRunAt },
    data: { nextRunAt: plannedAt },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.routine_id": routine.id,
    "circle_agent.routine_claimed": claimed.count === 1,
    "circle_agent.routine_missed": missed,
  });

  if (claimed.count === 0) return "skipped" as const;

  return yield* Effect.if(missed, {
    onTrue: () =>
      analytics
        .forAgent({ orgId: routine.organizationId, circleId: routine.teamId })
        .capture("circle_agent_routine_fired", {
          outcome: "missed",
          late_minutes: routineLateMinutes(timing),
          $insert_id: circleAgentRoutineSourceKey(run),
        })
        .pipe(Effect.as("missed" as const)),
    onFalse: () =>
      schedule("circle-agent-routine-run", {
        payload: run,
        idempotencyKey: routineRunKey(run),
        ...ROUTINE_RUN_JOB_OPTIONS,
      }).pipe(
        Effect.tapError(() => releaseClaim),
        Effect.as("enqueued" as const),
      ),
  });
});

export const sweepCircleAgentRoutines = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const due = yield* db.circleAgentRoutine.findMany({
    where: { status: "active", nextRunAt: { lte: new Date(now) } },
    orderBy: [{ nextRunAt: "asc" }, { id: "asc" }],
    take: ROUTINE_SWEEP_BATCH_SIZE,
    select: DUE_ROUTINE_SELECT,
  });
  const exits = yield* Effect.forEach(
    due,
    (routine) =>
      Option.match(Option.fromNullable(routine.nextRunAt), {
        onNone: () => Effect.succeed("skipped" as const),
        onSome: (plannedAt) =>
          sweepRoutine({ routine, plannedAt, now }).pipe(
            Effect.tapErrorCause((cause) =>
              Effect.logWarning("Failed to sweep a circle agent routine", {
                routineId: routine.id,
                cause,
              }),
            ),
          ),
      }).pipe(Effect.exit),
    { concurrency: ROUTINE_SWEEP_CONCURRENCY },
  );
  const outcomes = Array.filterMap(exits, (exit) =>
    Exit.match(exit, { onFailure: () => Option.none(), onSuccess: Option.some }),
  );
  const causes = Array.getSomes(Array.map(exits, Exit.causeOption));
  const counted = (outcome: (typeof outcomes)[number]) =>
    Array.length(Array.filter(outcomes, (each) => each === outcome));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.routines_due": due.length,
    "circle_agent.routines_enqueued": counted("enqueued"),
    "circle_agent.routines_missed": counted("missed"),
    "circle_agent.routines_failed": causes.length,
  });

  if (causes.length === 0) return;

  return yield* Effect.failCause(causes.reduce(Cause.parallel));
}).pipe(Effect.withSpan("circleAgent.routines.sweep"));
