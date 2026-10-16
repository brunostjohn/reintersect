/// <reference types="jest" />

import type { ConversationTask } from "./types";
import {
  activityListItems,
  activityRowAction,
  formatElapsed,
  taskLatestLine,
  taskName,
  taskOutputTarget,
} from "./activityRows";
import {
  mergeConversationTasks,
  runningTasks,
  taskElapsedMs,
  taskPhase,
  tasksByHarnessAgentId,
} from "./conversationTasks";

const task = (overrides: Partial<ConversationTask>): ConversationTask =>
  ({
    id: "task-a",
    conversationId: "conversation-a",
    kind: "Subagent",
    state: "Running",
    description: "List files in the workspace",
    activity: null,
    summary: null,
    toolCallId: null,
    commandId: null,
    subagentConversationId: null,
    harnessAgentId: null,
    startedAt: 1000,
    finishedAt: null,
    updatedAt: 1000,
    ...overrides,
  }) as ConversationTask;

describe("conversation tasks", () => {
  it("keeps turn-bound tasks running only while the turn is live", () => {
    const subagent = task({ kind: "Subagent" });
    const command = task({ kind: "Command" });

    expect(taskPhase({ task: subagent, turnLive: true })).toBe("running");
    expect(taskPhase({ task: subagent, turnLive: false })).toBe("stillRunning");
    expect(taskPhase({ task: command, turnLive: false })).toBe("running");
    expect(taskPhase({ task: task({ state: "Lost" }), turnLive: true })).toBe("lost");
  });

  it("merges recent and running rows newest first without duplicates", () => {
    const older = task({ id: "a", startedAt: 1 });
    const newer = task({ id: "b", startedAt: 2 });
    const updated = task({ id: "a", startedAt: 1, activity: "fresh" });

    expect(mergeConversationTasks([older, newer], [updated]).map(({ id }) => id)).toEqual([
      "b",
      "a",
    ]);
    expect(mergeConversationTasks([updated], [older])).toEqual([updated]);
  });

  it("lists running tasks oldest first and maps subagents by harness agent id", () => {
    const first = task({ id: "a", startedAt: 1, harnessAgentId: "agent-1" });
    const second = task({ id: "b", startedAt: 2, harnessAgentId: "agent-1" });

    expect(runningTasks([second, first]).map(({ id }) => id)).toEqual(["a", "b"]);
    expect(tasksByHarnessAgentId([second, first]).get("agent-1")?.id).toBe("b");
  });

  it("measures elapsed time from the phase", () => {
    const finished = task({ startedAt: 1000, finishedAt: 8000, updatedAt: 9000 });

    expect(taskElapsedMs({ task: finished, phase: "completed", nowMs: 99_000 })).toBe(7000);
    expect(taskElapsedMs({ task: finished, phase: "running", nowMs: 4000 })).toBe(3000);
    expect(taskElapsedMs({ task: finished, phase: "stillRunning", nowMs: 99_000 })).toBe(8000);
  });
});

describe("activity rows", () => {
  it("groups running tasks before finished ones with counts", () => {
    const items = activityListItems([
      task({ id: "done", state: "Completed", finishedAt: 5 }),
      task({ id: "live", state: "Running" }),
    ]);

    expect(items.map((item) => item.key)).toEqual([
      "section:running",
      "live",
      "section:finished",
      "done",
    ]);
  });

  it("opens subagents and expands output for commands, monitors and background commands", () => {
    expect(activityRowAction(task({ kind: "Subagent" }))).toBe("openSubagent");
    expect(activityRowAction(task({ kind: "Monitor" }))).toBe("toggleOutput");
    expect(activityRowAction(task({ kind: "Command", commandId: null }))).toBe("toggleOutput");
    expect(taskOutputTarget(task({ kind: "Command", commandId: "command-a" }))).toEqual({
      kind: "commandOutput",
      conversationId: "conversation-a",
      commandId: "command-a",
    });
    expect(activityRowAction(task({ kind: "RepositorySetup" }))).toBe("none");
  });

  it("routes native command chunks to task output while preserving host command output", () => {
    const native = task({ kind: "Command", toolCallId: "native-call", commandId: null });

    expect(taskOutputTarget(native)).toEqual({
      kind: "taskOutput",
      conversationId: "conversation-a",
      taskId: "task-a",
    });
    expect(taskOutputTarget({ ...native, toolCallId: null })).toEqual(taskOutputTarget(native));
    expect(taskOutputTarget({ ...native, commandId: "host-command" })).toEqual({
      kind: "commandOutput",
      conversationId: "conversation-a",
      commandId: "host-command",
    });
    expect(taskOutputTarget(task({ kind: "RepositorySetup" }))).toBeUndefined();
  });

  it("names monitors as watching and falls back to the kind name", () => {
    expect(taskName(task({ kind: "Monitor", description: "Server logs" }))).toBe(
      "Watching server logs",
    );
    expect(taskName(task({ kind: "BackgroundCommand", description: " " }))).toBe(
      "Background command",
    );
  });

  it("shows the live activity while ongoing and the summary once finished", () => {
    const row = task({ activity: "Reading files\nmore", summary: "Counted three" });

    expect(taskLatestLine(row, "running")).toBe("Reading files");
    expect(taskLatestLine(row, "completed")).toBe("Counted three");
  });

  it("formats elapsed time compactly", () => {
    expect(formatElapsed(7400)).toBe("7s");
    expect(formatElapsed(120_000)).toBe("2m");
    expect(formatElapsed(125_000)).toBe("2m 5s");
  });
});
