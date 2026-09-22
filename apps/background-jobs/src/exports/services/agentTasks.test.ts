import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { agentTaskFixture, taskRow } from "#testFixtures/agentTasks";
import {
  agentTaskSnapshot,
  createAgentTask,
  listAgentTasks,
  markAgentTaskTerminal,
  renderAgentTaskCompletedEvent,
  updateAgentTaskSummary,
} from "./agentTasks";

describe("renderAgentTaskCompletedEvent", () => {
  it("names the task, its kind, and its summary", () => {
    expect(renderAgentTaskCompletedEvent(taskRow({ continuationState: "Pending" }))).toBe(
      "Task task-1 (command: pnpm build) finished with state Failed.\nCommand exited with code 1.",
    );
  });

  it("omits the summary line when the task recorded none", () => {
    expect(
      renderAgentTaskCompletedEvent(
        taskRow({ continuationState: "Pending", kind: "RepositorySetup", summary: null }),
      ),
    ).toBe("Task task-1 (repository setup: pnpm build) finished with state Failed.");
  });
});

describe("agentTaskSnapshot", () => {
  it("projects the stored row onto the tool-facing shape", () => {
    expect(
      agentTaskSnapshot({
        ...taskRow({ continuationState: "Pending" }),
        commandId: "command-1",
        repository: { githubRepositoryId: "123" },
        startedAt: new Date(0),
        finishedAt: new Date(1000),
      }),
    ).toStrictEqual({
      taskId: "task-1",
      kind: "command",
      description: "pnpm build",
      state: "failed",
      summary: "Command exited with code 1.",
      commandId: "command-1",
      repositoryId: "123",
      startedAt: new Date(0).toISOString(),
      finishedAt: new Date(1000).toISOString(),
    });
  });
});

describe("createAgentTask", () => {
  it.effect("truncates an overlong description", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      yield* createAgentTask({
        conversationId: "conversation-1",
        kind: "Command",
        description: "x".repeat(400),
        initiatedByMemberId: "member-1",
        commandId: "command-1",
        continuation: "AwaitingCompletion",
        startedAt: new Date(0),
      });

      expect((fixture.creates[0] as { description: string }).description).toHaveLength(200);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("updateAgentTaskSummary", () => {
  it.effect("only touches a running task", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      yield* updateAgentTaskSummary({ taskId: "task-1", summary: "halfway" });

      expect(fixture.updates).toStrictEqual([
        { where: { id: "task-1", state: "Running" }, data: { summary: "halfway" } },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("markAgentTaskTerminal", () => {
  it.effect("promotes an awaited continuation and appends one completion event", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      yield* markAgentTaskTerminal({
        taskId: "task-1",
        state: "Failed",
        summary: "Command exited with code 1.",
      });

      expect(fixture.updates[1]).toStrictEqual({
        where: { id: "task-1" },
        data: { continuationState: "Pending" },
      });
      expect(fixture.systemEvents).toStrictEqual([
        {
          conversationId: "conversation-1",
          kind: "agent-task-completed",
          data: {
            taskId: "task-1",
            summary:
              "Task task-1 (command: pnpm build) finished with state Failed.\nCommand exited with code 1.",
          },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves a disabled continuation alone and writes no event", () => {
    const fixture = agentTaskFixture({ continuationState: "Disabled" });

    return Effect.gen(function* () {
      yield* markAgentTaskTerminal({ taskId: "task-1", state: "Completed" });

      expect(fixture.updates).toHaveLength(1);
      expect(fixture.systemEvents).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("writes no event when the task already settled", () => {
    const fixture = agentTaskFixture({ updateCount: 0 });

    return Effect.gen(function* () {
      yield* markAgentTaskTerminal({ taskId: "task-1", state: "Cancelled" });

      expect(fixture.systemEvents).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("listAgentTasks", () => {
  it.effect("filters by conversation, ids, and states with a bounded page", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      yield* listAgentTasks({
        conversationId: "conversation-1",
        taskIds: ["task-1"],
        states: ["Running"],
      });

      expect(fixture.queries[0]).toMatchObject({
        where: {
          conversationId: "conversation-1",
          id: { in: ["task-1"] },
          state: { in: ["Running"] },
        },
        orderBy: { startedAt: "desc" },
        take: 50,
      });
    }).pipe(Effect.provide(fixture.layer));
  });
});
