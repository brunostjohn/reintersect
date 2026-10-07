import type { AgentTaskKind } from "@reintersect/database/browser";
import type { TaskPhase } from "./types";
import { describe, expect, it } from "vitest";
import {
  isTaskPhaseOngoing,
  mergeConversationTasks,
  runningTasks,
  taskElapsedMs,
  taskPhase,
  tasksByHarnessAgentId,
  tasksById,
  tasksByToolCallId,
} from "./conversationTasks";
import { conversationTask } from "./taskFixtures";

const TASKS = [
  conversationTask({ id: "setup", kind: "RepositorySetup", startedAt: 1000 }),
  conversationTask({
    id: "agent-b",
    kind: "Subagent",
    toolCallId: "toolu_b",
    startedAt: 5000,
  }),
  conversationTask({
    id: "agent-a",
    kind: "Subagent",
    toolCallId: "toolu_a",
    startedAt: 5000,
  }),
  conversationTask({
    id: "server",
    kind: "BackgroundCommand",
    toolCallId: "toolu_server",
    startedAt: 3000,
  }),
  conversationTask({
    id: "tests",
    kind: "Command",
    state: "Completed",
    startedAt: 2000,
    finishedAt: 4000,
  }),
  conversationTask({ id: "gone", kind: "Subagent", state: "Lost", startedAt: 500 }),
];

describe("runningTasks", () => {
  it("keeps only running rows, oldest first, so rows never jump", () => {
    expect(runningTasks(TASKS).map(({ id }) => id)).toStrictEqual([
      "setup",
      "server",
      "agent-a",
      "agent-b",
    ]);
  });

  it("is empty when nothing runs", () => {
    expect(runningTasks(TASKS.filter(({ state }) => state !== "Running"))).toStrictEqual([]);
  });

  it("counts a running monitor", () => {
    const monitor = conversationTask({ id: "watch", kind: "Monitor", startedAt: 100 });

    expect(runningTasks([...TASKS, monitor]).map(({ id }) => id)).toStrictEqual([
      "watch",
      "setup",
      "server",
      "agent-a",
      "agent-b",
    ]);
  });
});

describe("mergeConversationTasks", () => {
  it("adds running rows the recent window missed, once, newest first", () => {
    const old = conversationTask({ id: "old-server", kind: "Command", startedAt: 100 });
    const merged = mergeConversationTasks(TASKS, [old, ...runningTasks(TASKS)]);

    expect(merged.map(({ id }) => id)).toStrictEqual([
      "agent-b",
      "agent-a",
      "server",
      "tests",
      "setup",
      "gone",
      "old-server",
    ]);
  });

  it("keeps the recent rows alone while the running rows are unknown", () => {
    expect(mergeConversationTasks([], [])).toStrictEqual([]);
    expect(mergeConversationTasks(TASKS, [])).toHaveLength(TASKS.length);
  });
});

describe("task lookups", () => {
  it("finds a row by id", () => {
    expect(tasksById(TASKS).get("tests")?.kind).toBe("Command");
    expect(tasksById(TASKS).get("missing")).toBeUndefined();
  });

  it("finds a row by the tool call that started it and skips rows without one", () => {
    const byToolCallId = tasksByToolCallId(TASKS);

    expect(byToolCallId.get("toolu_a")?.id).toBe("agent-a");
    expect(byToolCallId.get("toolu_server")?.id).toBe("server");
    expect(byToolCallId.size).toBe(3);
  });

  it("finds the newest subagent row for a harness agent id and skips other kinds", () => {
    const agentRow = (id: string, startedAt: number) =>
      conversationTask({ id, kind: "Subagent", harnessAgentId: "agent-1", startedAt });
    const byAgentId = tasksByHarnessAgentId([
      agentRow("first-run", 1000),
      agentRow("resumed-run", 9000),
      conversationTask({ id: "server", kind: "BackgroundCommand", harnessAgentId: "agent-2" }),
      ...TASKS,
    ]);

    expect(byAgentId.get("agent-1")?.id).toBe("resumed-run");
    expect(byAgentId.has("agent-2")).toBe(false);
    expect(byAgentId.size).toBe(1);
  });
});

describe("taskPhase", () => {
  it.each([
    ["Running", true, "running"],
    ["Running", false, "stillRunning"],
    ["Completed", true, "completed"],
    ["Failed", false, "failed"],
    ["Cancelled", true, "cancelled"],
    ["Lost", false, "lost"],
  ] as const)("reads a subagent %s with a live turn %s as %s", (state, turnLive, phase) => {
    expect(taskPhase({ task: { state, kind: "Subagent" }, turnLive })).toBe(phase);
  });

  it("freezes only the tasks that end with the turn", () => {
    const running = (kind: AgentTaskKind) =>
      taskPhase({ task: { state: "Running", kind }, turnLive: false });

    expect(running("Subagent")).toBe("stillRunning");
    expect(running("BackgroundCommand")).toBe("stillRunning");
    expect(running("Monitor")).toBe("stillRunning");
    expect(running("Command")).toBe("running");
    expect(running("RepositorySetup")).toBe("running");
  });

  it("treats only the running phases as ongoing", () => {
    const phases: TaskPhase[] = ["running", "stillRunning", "completed", "failed", "lost"];

    expect(phases.filter(isTaskPhaseOngoing)).toStrictEqual(["running", "stillRunning"]);
  });
});

describe("taskElapsedMs", () => {
  const task = { startedAt: 10_000, finishedAt: null, updatedAt: 52_000 };

  it("counts up to now while the turn is live", () => {
    expect(taskElapsedMs({ task, phase: "running", nowMs: 70_000 })).toBe(60_000);
  });

  it("freezes at the last update once the turn is no longer live", () => {
    expect(taskElapsedMs({ task, phase: "stillRunning", nowMs: 70_000 })).toBe(42_000);
    expect(taskElapsedMs({ task, phase: "stillRunning", nowMs: 900_000 })).toBe(42_000);
  });

  it("measures a settled row to its finish, or its last update without one", () => {
    expect(
      taskElapsedMs({ task: { ...task, finishedAt: 94_000 }, phase: "completed", nowMs: 0 }),
    ).toBe(84_000);
    expect(taskElapsedMs({ task, phase: "lost", nowMs: 0 })).toBe(42_000);
  });

  it("never goes negative", () => {
    expect(taskElapsedMs({ task, phase: "running", nowMs: 0 })).toBe(0);
  });
});
