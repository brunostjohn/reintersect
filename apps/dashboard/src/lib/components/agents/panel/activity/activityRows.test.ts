import type { ConversationTask } from "$lib/components/agents/activity/types";
import { describe, expect, it } from "vitest";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import { taskName } from "$lib/components/agents/activity/taskKind";
import {
  activityGroups,
  activityListItems,
  activityRowAction,
  outputStreamKey,
  taskLatestLine,
  taskOutputTarget,
} from "./activityRows";

const task = (fields: Partial<ConversationTask> & Pick<ConversationTask, "id" | "kind">) =>
  conversationTask(fields);

describe("activityGroups", () => {
  it("lists running tasks oldest first, then finished tasks newest first", () => {
    const tasks = [
      task({
        id: "done-early",
        kind: "Subagent",
        state: "Completed",
        startedAt: 1,
        finishedAt: 10,
      }),
      task({ id: "running-late", kind: "BackgroundCommand", startedAt: 50 }),
      task({ id: "failed-late", kind: "Command", state: "Failed", startedAt: 5, finishedAt: 40 }),
      task({ id: "running-early", kind: "Subagent", startedAt: 20 }),
      task({ id: "lost", kind: "Subagent", state: "Lost", startedAt: 2, updatedAt: 30 }),
    ];

    const groups = activityGroups(tasks);

    expect(groups.running.map(({ id }) => id)).toStrictEqual(["running-early", "running-late"]);
    expect(groups.finished.map(({ id }) => id)).toStrictEqual([
      "failed-late",
      "lost",
      "done-early",
    ]);
  });

  it("includes Reintersect commands and repository setup", () => {
    const groups = activityGroups([
      task({ id: "setup", kind: "RepositorySetup", startedAt: 1 }),
      task({ id: "command", kind: "Command", commandId: "command-1", startedAt: 2 }),
    ]);

    expect(groups.running.map(({ kind }) => kind)).toStrictEqual(["RepositorySetup", "Command"]);
  });

  it("flattens both groups into one keyed list headed by their counts", () => {
    const running = task({ id: "running", kind: "Subagent", startedAt: 1 });
    const done = task({ id: "done", kind: "Subagent", state: "Completed", finishedAt: 2 });

    expect(
      activityListItems(activityGroups([done, running])).map((item) =>
        item.type === "heading" ? `${item.key}:${item.count}` : item.key,
      ),
    ).toStrictEqual(["section:running:1", "running", "section:finished:1", "done"]);
    expect(activityListItems(activityGroups([done])).map(({ key }) => key)).toStrictEqual([
      "section:finished",
      "done",
    ]);
  });
});

describe("activity rows", () => {
  it("opens a subagent, shows a command's output in place and leaves setup as a plain row", () => {
    expect(activityRowAction(task({ id: "a", kind: "Subagent" }))).toBe("openSubagent");
    expect(activityRowAction(task({ id: "b", kind: "BackgroundCommand" }))).toBe("toggleOutput");
    expect(activityRowAction(task({ id: "c", kind: "Command", commandId: "command-1" }))).toBe(
      "toggleOutput",
    );
    expect(activityRowAction(task({ id: "d", kind: "Command" }))).toBe("toggleOutput");
    expect(activityRowAction(task({ id: "e", kind: "RepositorySetup" }))).toBe("none");
  });

  it("reads a background command from its task output and a command from the command output", () => {
    const background = taskOutputTarget(task({ id: "task-1", kind: "BackgroundCommand" }));
    const command = taskOutputTarget(
      task({ id: "task-2", kind: "Command", commandId: "command-2" }),
    );

    expect(background).toStrictEqual({
      kind: "taskOutput",
      conversationId: "conversation-fixture",
      taskId: "task-1",
    });
    expect(command).toStrictEqual({
      kind: "commandOutput",
      conversationId: "conversation-fixture",
      commandId: "command-2",
    });
    expect(background && outputStreamKey(background)).toBe("task:conversation-fixture:task-1");
    expect(command && outputStreamKey(command)).toBe("command:conversation-fixture:command-2");
    expect(taskOutputTarget(task({ id: "task-3", kind: "Subagent" }))).toBeUndefined();
  });

  it("reads a native command without a coding command id from its task output", () => {
    expect(taskOutputTarget(task({ id: "native-command", kind: "Command" }))).toStrictEqual({
      kind: "taskOutput",
      conversationId: "conversation-fixture",
      taskId: "native-command",
    });
  });

  it("names a row by its description and falls back to its kind", () => {
    expect(taskName(task({ id: "a", kind: "Subagent", description: "  Audit webhooks " }))).toBe(
      "Audit webhooks",
    );
    expect(taskName(task({ id: "b", kind: "BackgroundCommand" }))).toBe("Background command");
    expect(taskName(task({ id: "c", kind: "RepositorySetup" }))).toBe("Repository setup");
  });

  it("names a monitor by what it watches and shows its events like a background command", () => {
    const monitor = task({ id: "m", kind: "Monitor", description: "Dev server errors" });

    expect(taskName(monitor)).toBe("Watching dev server errors");
    expect(taskName(task({ id: "n", kind: "Monitor", description: "PR 1948 checks" }))).toBe(
      "Watching PR 1948 checks",
    );
    expect(taskName(task({ id: "o", kind: "Monitor" }))).toBe("Monitor");
    expect(activityRowAction(monitor)).toBe("toggleOutput");
    expect(taskOutputTarget(monitor)).toStrictEqual({
      kind: "taskOutput",
      conversationId: "conversation-fixture",
      taskId: "m",
    });
  });

  it("shows the latest activity while running and the summary once finished", () => {
    const running = task({ id: "a", kind: "Subagent", activity: "Reading billing.ts\nmore" });
    const finished = task({
      id: "b",
      kind: "Subagent",
      state: "Failed",
      activity: "Reading billing.ts",
      summary: "Rate limited by the provider",
    });

    expect(taskLatestLine(running, "running")).toBe("Reading billing.ts");
    expect(taskLatestLine(finished, "failed")).toBe("Rate limited by the provider");
    expect(taskLatestLine(task({ id: "c", kind: "Subagent" }), "running")).toBe("");
  });
});
