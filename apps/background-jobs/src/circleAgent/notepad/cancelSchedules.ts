import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Either, identity, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import {
  ROUTINE_FAILED_MESSAGE,
  ROUTINE_LIMIT_MESSAGE,
  ROUTINE_NOT_HERE_MESSAGE,
  WATCH_FAILED_MESSAGE,
  WATCH_LIMIT_MESSAGE,
  WATCH_NOT_HERE_MESSAGE,
} from "./scheduleMessages";
import { ledgerWrite, notepadSession, refused } from "./toolFlow";
import { CircleAgentNotepadTurn } from "./types";

export const CancelRoutine = Tool.make("CancelRoutine", {
  description:
    "Stop a routine that runs in this circle. Use it only when someone asks you to stop it or it plainly no longer fits. Your reply must say which routine stopped.",
  parameters: {
    routineId: Schema.String.annotations({
      description: "The id of the routine to stop, from your notepad.",
    }),
  },
  success: Schema.Struct({
    cancelled: Schema.Literal(true).annotations({ description: "The routine is stopped." }),
    routineId: Schema.String.annotations({ description: "The stopped routine's id." }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [PrismaService, AnalyticsService, CircleAgentNotepadTurn, CircleAgentWriteLedger],
})
  .annotate(Tool.Title, "Stop a routine")
  .annotate(InvocationStatus, { invoking: "Stopping a routine", invoked: "Stopped a routine" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const CancelWatch = Tool.make("CancelWatch", {
  description:
    "Stop a watch that reports to this circle. Use it only when someone asks you to stop it or it plainly no longer fits. Your reply must say which watch stopped.",
  parameters: {
    watchId: Schema.String.annotations({
      description: "The id of the watch to stop, from your notepad.",
    }),
  },
  success: Schema.Struct({
    cancelled: Schema.Literal(true).annotations({ description: "The watch is stopped." }),
    watchId: Schema.String.annotations({ description: "The stopped watch's id." }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [PrismaService, AnalyticsService, CircleAgentNotepadTurn, CircleAgentWriteLedger],
})
  .annotate(Tool.Title, "Stop a watch")
  .annotate(InvocationStatus, { invoking: "Stopping a watch", invoked: "Stopped a watch" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const homedRoutine = Effect.fn("circleAgent.notepad.homedRoutine")(function* (routineId: string) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const routine = yield* db.circleAgentRoutine.findFirst({
    where: { id: routineId, teamId: turn.circleId },
    select: { id: true, runCount: true },
  });

  return Either.fromOption(Option.fromNullable(routine), () => ROUTINE_NOT_HERE_MESSAGE);
});

const homedWatch = Effect.fn("circleAgent.notepad.homedWatch")(function* (watchId: string) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const watch = yield* db.circleAgentWatch.findFirst({
    where: { id: watchId, teamId: turn.circleId },
    select: { id: true, hitCount: true },
  });

  return Either.fromOption(Option.fromNullable(watch), () => WATCH_NOT_HERE_MESSAGE);
});

interface StoppedRoutine {
  readonly id: string;
  readonly runCount: number;
}

const deleteRoutine = Effect.fn("circleAgent.notepad.deleteRoutine")(function* ({
  id,
  runCount,
}: StoppedRoutine) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;
  const analytics = yield* AnalyticsService;

  yield* db.circleAgentRoutine.delete({ where: { id }, select: { id: true } });
  yield* notepadSession(analytics, turn).capture("circle_agent_routine_cancelled", {
    run_count: runCount,
    via: "agent",
    $insert_id: `circle-agent-routine-cancelled-${id}`,
  });

  return id;
});

interface StoppedWatch {
  readonly id: string;
  readonly hitCount: number;
}

const deleteWatch = Effect.fn("circleAgent.notepad.deleteWatch")(function* ({
  id,
  hitCount,
}: StoppedWatch) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;
  const analytics = yield* AnalyticsService;

  yield* db.circleAgentWatch.delete({ where: { id }, select: { id: true } });
  yield* notepadSession(analytics, turn).capture("circle_agent_watch_cancelled", {
    hit_count: hitCount,
    via: "agent",
    $insert_id: `circle-agent-watch-cancelled-${id}`,
  });

  return id;
});

export const CancelRoutineLive = Effect.fn("circleAgent.CancelRoutineLive")(function* ({
  routineId,
}: Tool.Parameters<typeof CancelRoutine>): EffectToolFn<typeof CancelRoutine> {
  const found = yield* withSafeToolFailure(homedRoutine(routineId));

  if (Either.isLeft(found)) return yield* refused(found.left);

  const cancelled = yield* ledgerWrite({
    kind: "routine",
    toolName: CancelRoutine.name,
    limitMessage: ROUTINE_LIMIT_MESSAGE,
    failedMessage: ROUTINE_FAILED_MESSAGE,
    write: deleteRoutine(found.right),
    targetRef: identity,
  });

  return { cancelled: true as const, routineId: cancelled };
});

export const CancelWatchLive = Effect.fn("circleAgent.CancelWatchLive")(function* ({
  watchId,
}: Tool.Parameters<typeof CancelWatch>): EffectToolFn<typeof CancelWatch> {
  const found = yield* withSafeToolFailure(homedWatch(watchId));

  if (Either.isLeft(found)) return yield* refused(found.left);

  const cancelled = yield* ledgerWrite({
    kind: "watch",
    toolName: CancelWatch.name,
    limitMessage: WATCH_LIMIT_MESSAGE,
    failedMessage: WATCH_FAILED_MESSAGE,
    write: deleteWatch(found.right),
    targetRef: identity,
  });

  return { cancelled: true as const, watchId: cancelled };
});
