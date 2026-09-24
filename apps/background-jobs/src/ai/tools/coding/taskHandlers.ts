import type { Tool } from "@effect/ai";
import type { AwaitTasks, CheckTasks } from "./tools";
import { Array, Duration, Effect, Option, Schedule, Stream } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";

const AWAIT_TASKS_DEFAULT_WAIT_MILLISECONDS = 120_000;
const TASK_POLL_INTERVAL = Duration.seconds(1);

const taskSnapshots = (taskIds: ReadonlyArray<string>) =>
  Effect.flatMap(CodingWorkspace, (workspace) => workspace.taskSnapshots({ taskIds })).pipe(
    Effect.map((tasks) => ({
      tasks,
      allDone: Array.every(tasks, (task) => task.state !== "running"),
    })),
  );

const resolveTaskIds = (taskIds: ReadonlyArray<string> | undefined) =>
  taskIds === undefined || Array.isEmptyReadonlyArray(taskIds)
    ? Effect.flatMap(CodingWorkspace, (workspace) =>
        workspace.taskSnapshots({ states: ["Running"] }),
      ).pipe(Effect.map(Array.map((task) => task.taskId)))
    : Effect.succeed(taskIds);

export const CheckTasksLive = Effect.fn("ai.CheckTasksLive")(function* ({
  taskIds,
}: Tool.Parameters<typeof CheckTasks>) {
  const ids = yield* resolveTaskIds(taskIds);

  return yield* taskSnapshots(ids);
});

export const awaitTasksStream = Effect.fn("ai.awaitTasksStream")(function* ({
  taskIds,
  waitMilliseconds = AWAIT_TASKS_DEFAULT_WAIT_MILLISECONDS,
}: Tool.Parameters<typeof AwaitTasks>) {
  const ids = yield* resolveTaskIds(taskIds);

  return Stream.repeatEffectWithSchedule(
    taskSnapshots(ids),
    Schedule.spaced(TASK_POLL_INTERVAL),
  ).pipe(
    Stream.take(Math.ceil(waitMilliseconds / Duration.toMillis(TASK_POLL_INTERVAL))),
    Stream.takeUntil(({ allDone }) => allDone),
  );
});

export const AwaitTasksLive = Effect.fn("ai.AwaitTasksLive")(function* (
  input: Tool.Parameters<typeof AwaitTasks>,
) {
  return yield* Stream.runLast(yield* awaitTasksStream(input)).pipe(Effect.map(Option.getOrThrow));
});
