import type { AgentActivitySource } from "$lib/analytics/types";
import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { ChainPart } from "$lib/components/agents/parts/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import ActivityNavigationTestHost from "./ActivityNavigationTestHost.test.svelte";
import { ActivityNavigator } from "./activityNavigator";

interface HostOptions {
  readonly enabled?: boolean;
  readonly source?: AgentActivitySource;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const NOW = Date.now();

const stepPart = (toolCallId: string, step: Record<string, unknown>) =>
  ({
    type: "harness-step",
    toolCallId,
    toolName: toolCallId,
    state: "output-available",
    step,
  }) as unknown as ChainPart;

const PARTS = [
  stepPart("toolu_agent", {
    kind: "subagent",
    description: "Count files",
    prompt: "Count the files in the sandbox.",
    background: true,
  }),
  stepPart("toolu_server", {
    kind: "backgroundCommand",
    command: "pnpm dev",
    description: "Start the dev server",
  }),
];

const TASKS: ReadonlyArray<ConversationTask> = [
  conversationTask({
    id: "task-agent",
    kind: "Subagent",
    toolCallId: "toolu_agent",
    description: "Count files",
    startedAt: NOW - 42_000,
  }),
  conversationTask({
    id: "task-server",
    kind: "BackgroundCommand",
    toolCallId: "toolu_server",
    description: "pnpm dev",
    startedAt: NOW - 90_000,
  }),
  conversationTask({
    id: "task-python",
    kind: "Command",
    commandId: "command-python",
    description: "python3 -i",
    startedAt: NOW - 10_000,
  }),
];

const fakePanel = () => ({
  openActivity: vi.fn(),
  openSubagent: vi.fn(),
  openCommandTerminal: vi.fn(),
});

const zeroContext = () =>
  new Map<unknown, unknown>([
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: { memberId: "member-1", orgId: "organization-1", userId: "user-1" },
        current: {},
        destroyView: vi.fn(),
        materialize: () => ({
          current: TASKS,
          details: { type: "complete" },
          destroy: vi.fn(),
          updateTTL: vi.fn(),
        }),
      },
    ],
  ]);

const renderChain = ({ enabled = true, source }: HostOptions = {}) => {
  const panel = fakePanel();

  render(ActivityNavigationTestHost, {
    props: { parts: PARTS, panel, enabled, ...(source ? { source } : {}) },
    context: zeroContext(),
  });

  return panel;
};

const openRows = async () => {
  for (const row of Array.from(document.querySelectorAll<HTMLElement>("[data-part-activity]"))) {
    await fireEvent.click(row);
  }
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("activity navigation in the transcript", () => {
  it("adds open and show output to the steps, and never a terminal a harness command lacks", async () => {
    const panel = renderChain();

    await openRows();

    expect(
      Array.from(document.querySelectorAll<HTMLElement>("[data-task-action]")).map(
        (button) => button.dataset.taskAction,
      ),
    ).toStrictEqual(["openSubagent", "showOutput"]);

    await fireEvent.click(screen.getByRole("button", { name: "Open subagent: Count files" }));
    await fireEvent.click(screen.getByRole("button", { name: "Show output" }));

    expect(panel.openSubagent).toHaveBeenCalledWith({
      taskId: "task-agent",
      description: "Count files",
      source: "transcript",
    });
    expect(panel.openActivity).toHaveBeenCalledWith({
      source: "transcript",
      taskId: "task-server",
    });
  });

  it("records the scope's own source inside it", async () => {
    const panel = renderChain({ source: "activity" });

    await openRows();
    await fireEvent.click(screen.getByRole("button", { name: "Open subagent: Count files" }));

    expect(panel.openSubagent).toHaveBeenCalledWith(
      expect.objectContaining({ source: "activity" }),
    );
  });

  it("offers nothing for an agent without activity", async () => {
    renderChain({ enabled: false });

    await openRows();

    expect(document.querySelector("[data-task-action]")).toBeNull();
  });
});

describe("ActivityNavigator", () => {
  it("attaches a terminal to a Reintersect command and ignores tasks without one", () => {
    const panel = fakePanel();
    const tasks = new Map(TASKS.map((task) => [task.id, task]));
    const navigator = new ActivityNavigator({
      panel,
      task: (taskId) => tasks.get(taskId),
      enabled: () => true,
    });

    navigator.attachTerminal("task-server");
    navigator.stepNavigation("activity").attachTerminal?.("task-python");

    expect(panel.openCommandTerminal).toHaveBeenCalledTimes(1);
    expect(panel.openCommandTerminal).toHaveBeenCalledWith({
      commandId: "command-python",
      command: "python3 -i",
    });
  });
});
