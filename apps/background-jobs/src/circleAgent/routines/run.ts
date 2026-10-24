import type { Prisma } from "@reintersect/database";
import type { CircleAgentRoutineRunPayload, RoutineFiredOutcome } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, HashSet, Option } from "effect";
import { CircleAgentUnpromptedScheduling, UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import { connectedCircleIds } from "#services/connectedCircles";
import { circleAgentRoutineSourceKey, routineLateMinutes, routineRunKey } from "./config.ts";

const ROUTINE_RUN_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  status: true,
  team: { select: { external: true } },
} satisfies Prisma.CircleAgentRoutineSelect;

type RoutineRunRow = Prisma.CircleAgentRoutineGetPayload<{ select: typeof ROUTINE_RUN_SELECT }>;

interface RoutineFiring {
  readonly routine: RoutineRunRow;
  readonly payload: CircleAgentRoutineRunPayload;
  readonly now: number;
}

const pauseSharedRoutine = Effect.fn("circleAgent.routines.pause")(function* ({
  routine,
}: RoutineFiring) {
  const db = yield* PrismaService;

  const paused = yield* db.circleAgentRoutine.updateMany({
    where: { id: routine.id, status: "active" },
    data: { status: "paused", pausedReason: "circleShared" },
  });

  return { first: paused.count === 1, outcome: "paused" as const };
});

const startRoutineTurn = Effect.fn("circleAgent.routines.startTurn")(function* ({
  routine,
  payload,
  now,
}: RoutineFiring) {
  const db = yield* PrismaService;
  const scheduling = yield* CircleAgentUnpromptedScheduling;

  const scheduled = yield* scheduling.schedule({
    organizationId: routine.organizationId,
    circleId: routine.teamId,
    sourceKey: routineRunKey(payload),
    anchor: UnpromptedAnchor.NewMessage({ teamId: routine.teamId }),
    origin: { _tag: "Routine", routineId: routine.id, plannedAt: payload.plannedAt },
    connectionMemberId: Option.none(),
  });
  const recorded = yield* db.circleAgentRoutine.updateMany({
    where: {
      id: routine.id,
      OR: [{ lastRunAt: null }, { lastRunAt: { lt: new Date(payload.plannedAt) } }],
    },
    data: { lastRunAt: new Date(now), runCount: { increment: 1 } },
  });
  const outcome: RoutineFiredOutcome = scheduled === "unavailable" ? "unavailable" : "posted";

  yield* Effect.annotateCurrentSpan({
    "circle_agent.routine_schedule": scheduled,
    "circle_agent.routine_recorded": recorded.count === 1,
  });

  return { first: recorded.count === 1, outcome };
});

const fireRoutine = Effect.fn("circleAgent.routines.fire")(function* (firing: RoutineFiring) {
  const analytics = yield* AnalyticsService;

  const { routine, payload, now } = firing;
  const connected = yield* connectedCircleIds([routine.teamId]);
  const shared = routine.team.external || HashSet.has(connected, routine.teamId);
  const fired = yield* Effect.if(shared, {
    onTrue: () => pauseSharedRoutine(firing),
    onFalse: () => startRoutineTurn(firing),
  });

  yield* Effect.annotateCurrentSpan({ "circle_agent.routine_outcome": fired.outcome });

  yield* analytics
    .forAgent({ orgId: routine.organizationId, circleId: routine.teamId })
    .capture("circle_agent_routine_fired", {
      outcome: fired.outcome,
      late_minutes: routineLateMinutes({ plannedAt: payload.plannedAt, now }),
      $insert_id: circleAgentRoutineSourceKey(payload),
    })
    .pipe(Effect.when(() => fired.first));
});

export const runCircleAgentRoutine = Effect.fn("circleAgent.routines.run")(function* (
  payload: CircleAgentRoutineRunPayload,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const routine = yield* db.circleAgentRoutine
    .findUnique({ where: { id: payload.routineId }, select: ROUTINE_RUN_SELECT })
    .pipe(
      Effect.map((row) =>
        Option.filter(Option.fromNullable(row), ({ status }) => status === "active"),
      ),
    );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.routine_id": payload.routineId,
    "circle_agent.routine_active": Option.isSome(routine),
  });

  yield* Option.match(routine, {
    onNone: () => Effect.void,
    onSome: (active) => fireRoutine({ routine: active, payload, now }),
  });
});
