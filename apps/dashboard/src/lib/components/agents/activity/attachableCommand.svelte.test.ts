import type { ConversationTask } from "./types";
import { describe, expect, it, vi } from "vitest";
import { useAttachableCommand } from "./attachableCommand.svelte";
import { conversationTask } from "./taskFixtures";

const mocks = vi.hoisted(() => ({
  query: undefined as (() => unknown) | undefined,
  command: undefined as { interactive: boolean; state: string } | undefined,
}));

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { codingCommand: (args: unknown) => ({ name: "codingCommand", args }) } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.query = query;

    return {
      get current() {
        return query() === undefined ? undefined : mocks.command;
      },
    };
  },
}));

const RUNNING_COMMAND = conversationTask({
  id: "task-command",
  kind: "Command",
  commandId: "command-1",
});

const attachableFor = (task: ConversationTask) => {
  const attachable = useAttachableCommand(() => task);

  return { query: mocks.query?.(), current: attachable.current };
};

describe("useAttachableCommand", () => {
  it("reads the command only for a running Reintersect command", () => {
    mocks.command = { interactive: true, state: "Running" };

    expect(attachableFor(RUNNING_COMMAND)).toStrictEqual({
      query: {
        name: "codingCommand",
        args: { conversationId: RUNNING_COMMAND.conversationId, commandId: "command-1" },
      },
      current: true,
    });
  });

  it.each([
    ["a subagent", conversationTask({ id: "agent", kind: "Subagent" })],
    ["a background command", conversationTask({ id: "server", kind: "BackgroundCommand" })],
    ["a repository setup", conversationTask({ id: "setup", kind: "RepositorySetup" })],
    ["a finished command", { ...RUNNING_COMMAND, state: "Completed" as const }],
    ["a command row without its command", { ...RUNNING_COMMAND, commandId: null }],
  ])("never subscribes for %s", (_label, task) => {
    mocks.command = { interactive: true, state: "Running" };

    expect(attachableFor(task)).toStrictEqual({ query: undefined, current: false });
  });

  it("does not attach to a command that has no terminal", () => {
    mocks.command = { interactive: false, state: "Running" };

    expect(attachableFor(RUNNING_COMMAND).current).toBe(false);
  });
});
