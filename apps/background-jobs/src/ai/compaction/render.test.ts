import type { AgentTaskSnapshot } from "#ai/tools/coding/schemas";
import { describe, expect, it } from "vitest";
import { renderCompactionBody } from "./render";

const SETUP_TASK: AgentTaskSnapshot = {
  taskId: "task-1",
  kind: "repositorySetup",
  description: "Set up acme/widget",
  state: "running",
  startedAt: "2026-09-21T10:14:03.000Z",
};

const COMMAND_TASK: AgentTaskSnapshot = {
  taskId: "task-2",
  kind: "command",
  description: "pnpm test --filter api",
  state: "running",
  commandId: "command-1",
  startedAt: "2026-09-21T10:15:41.000Z",
};

describe("renderCompactionBody", () => {
  it("lists the tasks that were still running when the summary was written", () => {
    const body = renderCompactionBody({
      summary: "Everything so far.",
      retainedUserMessages: ["Sort my inbox"],
      runningTasks: [SETUP_TASK, COMMAND_TASK],
    });

    expect(body).toContain("## Running tasks");
    expect(body).toContain("call AwaitTasks with these ids (or CheckTasks once)");
    expect(body).toContain(
      "- task-1 · repository setup · Set up acme/widget · started 2026-09-21T10:14:03.000Z",
    );
    expect(body).toContain(
      "- task-2 · command · pnpm test --filter api · started 2026-09-21T10:15:41.000Z",
    );
  });

  it("omits the running tasks block when nothing is running", () => {
    const body = renderCompactionBody({
      summary: "Everything so far.",
      retainedUserMessages: ["Sort my inbox"],
      runningTasks: [],
    });

    expect(body).not.toContain("## Running tasks");
    expect(body).toContain("Sort my inbox");
  });
});
