import type { AgentTaskSnapshot } from "./schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Layer, TestClock } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingConversationContext } from "./context";
import { AwaitTasksLive, CheckTasksLive } from "./taskHandlers";

type TaskSnapshotCall = NonNullable<Parameters<CodingWorkspace["taskSnapshots"]>[0]>;

type TaskCalls = Array<TaskSnapshotCall>;

const task = (taskId: string, state: AgentTaskSnapshot["state"]): AgentTaskSnapshot => ({
  taskId,
  kind: "command",
  description: `pnpm test ${taskId}`,
  state,
  startedAt: "2026-09-21T10:15:41.000Z",
});

const workspaceLayer = (
  snapshots: (call: TaskSnapshotCall) => ReadonlyArray<AgentTaskSnapshot>,
  calls: TaskCalls,
) =>
  Layer.mergeAll(
    Layer.succeed(CodingWorkspace, {
      taskSnapshots: (options: TaskSnapshotCall = {}) =>
        Effect.sync(() => {
          calls.push(options);

          return snapshots(options);
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

describe("CheckTasksLive", () => {
  it.effect("returns the requested tasks immediately", () => {
    const calls: TaskCalls = [];
    const layer = workspaceLayer(
      () => [task("task-1", "running"), task("task-2", "completed")],
      calls,
    );

    return Effect.gen(function* () {
      const result = yield* CheckTasksLive({ taskIds: ["task-1", "task-2"] });

      expect(result.allDone).toBe(false);
      expect(result.tasks.map(({ taskId }) => taskId)).toEqual(["task-1", "task-2"]);
      expect(calls).toEqual([{ taskIds: ["task-1", "task-2"] }]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("reads an empty taskIds list as every running task", () => {
    const calls: TaskCalls = [];
    const layer = workspaceLayer(() => [task("task-1", "running")], calls);

    return Effect.gen(function* () {
      const result = yield* CheckTasksLive({ taskIds: [] });

      expect(calls).toEqual([{ states: ["Running"] }, { taskIds: ["task-1"] }]);
      expect(result.tasks.map(({ taskId }) => taskId)).toEqual(["task-1"]);
      expect(result.allDone).toBe(false);
    }).pipe(Effect.provide(layer));
  });

  it.effect("reports everything done once no task is running", () => {
    const calls: TaskCalls = [];
    const layer = workspaceLayer(() => [task("task-1", "failed")], calls);

    return Effect.gen(function* () {
      const result = yield* CheckTasksLive({ taskIds: ["task-1"] });

      expect(result.allDone).toBe(true);
    }).pipe(Effect.provide(layer));
  });
});

describe("AwaitTasksLive", () => {
  it.effect("returns as soon as every listed task is terminal", () => {
    const calls: TaskCalls = [];
    const layer = workspaceLayer(
      () => [task("task-1", calls.length === 1 ? "running" : "completed")],
      calls,
    );

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        AwaitTasksLive({ taskIds: ["task-1"], waitMilliseconds: 600_000 }),
      );

      yield* TestClock.adjust("1 second");
      const result = yield* Fiber.join(fiber);

      expect(result.allDone).toBe(true);
      expect(calls).toHaveLength(2);
    }).pipe(Effect.provide(layer));
  });

  it.effect("stops at the requested bound while the tasks keep running", () => {
    const calls: TaskCalls = [];
    const layer = workspaceLayer(() => [task("task-1", "running")], calls);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        AwaitTasksLive({ taskIds: ["task-1"], waitMilliseconds: 3000 }),
      );

      yield* TestClock.adjust("3 seconds");
      const result = yield* Fiber.join(fiber);

      expect(result.allDone).toBe(false);
      expect(result.tasks.map(({ state }) => state)).toEqual(["running"]);
      expect(calls).toHaveLength(3);
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves the running tasks once, when the call starts", () => {
    const calls: TaskCalls = [];
    const layer = workspaceLayer(
      ({ taskIds }) =>
        taskIds === undefined
          ? [task("task-1", "running")]
          : [task("task-1", "completed"), task("task-3", "running")].filter(({ taskId }) =>
              taskIds.includes(taskId),
            ),
      calls,
    );

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(AwaitTasksLive({}));

      yield* TestClock.adjust("1 second");
      const result = yield* Fiber.join(fiber);

      expect(calls).toEqual([{ states: ["Running"] }, { taskIds: ["task-1"] }]);
      expect(result.tasks.map(({ taskId }) => taskId)).toEqual(["task-1"]);
      expect(result.allDone).toBe(true);
    }).pipe(Effect.provide(layer));
  });

  it.effect("is interruptible while it waits", () => {
    const calls: TaskCalls = [];
    const layer = workspaceLayer(() => [task("task-1", "running")], calls);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        AwaitTasksLive({ taskIds: ["task-1"], waitMilliseconds: 600_000 }),
      );

      yield* TestClock.adjust("2 seconds");
      const exit = yield* Fiber.interrupt(fiber);

      expect(Exit.isInterrupted(exit)).toBe(true);
      expect(calls.length).toBeLessThan(600);
    }).pipe(Effect.provide(layer));
  });
});
