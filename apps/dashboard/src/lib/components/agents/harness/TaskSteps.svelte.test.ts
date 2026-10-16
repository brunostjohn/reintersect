import type { ActivityNavigation, ConversationTask } from "$lib/components/agents/activity/types";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import TaskChainTestHost from "./TaskChainTestHost.test.svelte";

interface HostOptions {
  readonly tasks?: ReadonlyArray<ConversationTask>;
  readonly turnLive?: boolean;
  readonly navigation?: ActivityNavigation;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const NOW = Date.parse("2026-09-30T18:00:00.000Z");

const LAUNCHED = { isAsync: true, status: "async_launched", agentId: "a621105fc80f33c9a" };

const tool = (type: string, toolCallId: string, fields: Record<string, unknown>) => ({
  type,
  toolCallId,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const SUBAGENT = tool("tool-Agent", "toolu_agent", {
  input: {
    description: "Count files",
    prompt: "Count the files in the sandbox.",
    run_in_background: true,
  },
  output: LAUNCHED,
});

const SECOND_SUBAGENT = tool("tool-Agent", "toolu_second", {
  input: { description: "Read the README", run_in_background: true },
  output: LAUNCHED,
});

const BACKGROUND_COMMAND = tool("tool-bash", "toolu_server", {
  input: { command: "pnpm dev", description: "Start the dev server", run_in_background: true },
  output: { stdout: "", stderr: "", interrupted: false, backgroundTaskId: "b7k2m9q4x" },
});

const MONITOR = tool("tool-Monitor", "toolu_monitor", {
  input: { command: "gh pr checks 1948 --watch", description: "PR 1948 checks" },
  output: { taskId: "m3c8r1" },
});

const monitorRow = (fields: Partial<ConversationTask> = {}) =>
  conversationTask({
    id: "task-monitor",
    kind: "Monitor",
    toolCallId: "toolu_monitor",
    description: "PR 1948 checks",
    startedAt: NOW - 60_000,
    updatedAt: NOW - 1000,
    ...fields,
  });

const agentRow = (fields: Partial<ConversationTask> = {}) =>
  conversationTask({
    id: "task-agent",
    kind: "Subagent",
    toolCallId: "toolu_agent",
    description: "Count files",
    startedAt: NOW - 42_000,
    updatedAt: NOW - 2000,
    ...fields,
  });

const serverRow = (fields: Partial<ConversationTask> = {}) =>
  conversationTask({
    id: "task-server",
    kind: "BackgroundCommand",
    toolCallId: "toolu_server",
    description: "Start the dev server",
    startedAt: NOW - 90_000,
    updatedAt: NOW - 1000,
    ...fields,
  });

const renderChain = (
  parts: ReadonlyArray<unknown>,
  { tasks = [], turnLive = true, navigation }: HostOptions = {},
) =>
  render(TaskChainTestHost, {
    props: { parts, tasks, turnLive, ...(navigation ? { navigation } : {}) },
  });

const normalized = (value: string | null | undefined) => value?.replace(/\s+/g, " ").trim();

const rowText = (container: HTMLElement, index = 0) =>
  normalized(container.querySelectorAll("[data-part-activity]")[index]?.textContent);

const openRow = async (container: HTMLElement, index = 0) => {
  const row = container.querySelectorAll<HTMLElement>("[data-part-activity]")[index];

  if (!row) throw new Error("Expected a chain row to open");

  await fireEvent.click(row);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a subagent step with its task row", () => {
  it("keeps the step's own wording until a task row lands", () => {
    const { container } = renderChain([SUBAGENT]);

    expect(rowText(container)).toBe("Started a background subagent to count files.");
    expect(container.querySelector("[data-task-elapsed]")).toBeNull();
  });

  it("shows a running subagent's latest activity and elapsed time", () => {
    const { container } = renderChain([SUBAGENT], {
      tasks: [agentRow({ activity: "Reading src/lib/files.ts" })],
    });

    expect(rowText(container)).toContain("Running a subagent to count files…");
    expect(normalized(container.querySelector("[data-task-elapsed]")?.textContent)).toBe("42s");
    expect(container.querySelector("[data-task-activity]")?.textContent).toContain(
      "Reading src/lib/files.ts",
    );
  });

  it("freezes the clock and says still running once the turn is over", () => {
    const { container } = renderChain([SUBAGENT], {
      turnLive: false,
      tasks: [agentRow({ startedAt: NOW - 600_000, updatedAt: NOW - 300_000 })],
    });

    expect(rowText(container)).toContain("Still running a subagent to count files.");
    expect(normalized(container.querySelector("[data-task-elapsed]")?.textContent)).toBe("5m");
  });

  it.each([
    ["Completed", "Ran a subagent to count files."],
    ["Failed", "Subagent failed to count files."],
    ["Cancelled", "Stopped a subagent to count files."],
    ["Lost", "The subagent to count files stopped with the sandbox."],
  ] as const)("reads a %s row from the row, not the step", (state, label) => {
    const { container } = renderChain([SUBAGENT], {
      tasks: [agentRow({ state, finishedAt: NOW - 12_000 })],
    });

    expect(rowText(container)).toBe(`${label} 30s`);
    expect(container.querySelector("[data-task-activity]")).toBeNull();
  });

  it("shows the row's summary as the result of a background subagent", async () => {
    const { container } = renderChain([SUBAGENT], {
      tasks: [agentRow({ state: "Completed", finishedAt: NOW, summary: "There are 4 files." })],
    });

    await openRow(container);

    const detail = container.querySelector<HTMLElement>("[data-subagent-detail]");

    expect(detail && (await within(detail).findByText("There are 4 files."))).toBeTruthy();
  });

  it("hides Open until the panel can open a subagent", async () => {
    const { container } = renderChain([SUBAGENT], { tasks: [agentRow()] });

    await openRow(container);

    expect(container.querySelector("[data-task-actions]")).toBeNull();
    cleanup();

    const openSubagent = vi.fn();
    const view = renderChain([SUBAGENT], { tasks: [agentRow()], navigation: { openSubagent } });

    await openRow(view.container);
    await fireEvent.click(
      await screen.findByRole("button", { name: "Open subagent: Count files" }),
    );

    expect(openSubagent).toHaveBeenCalledWith("task-agent");
  });
});

describe("a background command step with its task row", () => {
  it("reads live state from the row", () => {
    const { container } = renderChain([BACKGROUND_COMMAND], {
      tasks: [serverRow({ activity: "ready in 812 ms" })],
    });

    expect(rowText(container)).toContain("Running pnpm dev in the background…");
    expect(normalized(container.querySelector("[data-task-elapsed]")?.textContent)).toBe("1m 30s");
    expect(container.querySelector("[data-task-activity]")?.textContent).toContain(
      "ready in 812 ms",
    );
  });

  it("offers the output the panel provides and never a terminal it has no TTY for", async () => {
    const showOutput = vi.fn();
    const attachTerminal = vi.fn();
    const withoutNavigation = renderChain([BACKGROUND_COMMAND], { tasks: [serverRow()] });

    await openRow(withoutNavigation.container);

    expect(withoutNavigation.container.querySelector("[data-task-actions]")).toBeNull();
    cleanup();

    const outputOnly = renderChain([BACKGROUND_COMMAND], {
      tasks: [serverRow()],
      navigation: { showOutput },
    });

    await openRow(outputOnly.container);

    expect(screen.getByRole("button", { name: "Show output" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open in terminal" })).toBeNull();
    cleanup();

    const both = renderChain([BACKGROUND_COMMAND], {
      tasks: [serverRow()],
      navigation: { showOutput, attachTerminal },
    });

    await openRow(both.container);

    expect(screen.getByRole("button", { name: "Show output" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open in terminal" })).toBeNull();
    expect(attachTerminal).not.toHaveBeenCalled();
  });
});

describe("a monitor step with its task row", () => {
  it("renders a foreground CI command with the existing monitor clock and output action", async () => {
    const showOutput = vi.fn();
    const foreground = tool("tool-bash", "toolu_monitor", {
      state: "input-available",
      input: { command: "gh pr checks 1948 --watch" },
    });
    const { container } = renderChain([foreground], {
      tasks: [monitorRow()],
      navigation: { showOutput },
    });

    expect(rowText(container)).toContain("Watching PR 1948 checks…");
    expect(normalized(container.querySelector("[data-task-elapsed]")?.textContent)).toBe("1m");
    expect(container.textContent).not.toContain("Running command");

    await openRow(container);
    await fireEvent.click(screen.getByRole("button", { name: "Show output" }));

    expect(showOutput).toHaveBeenCalledWith("task-monitor");
  });

  it("keeps the step's own wording until a task row lands", () => {
    const { container } = renderChain([MONITOR]);

    expect(rowText(container)).toBe("Started watching gh pr checks 1948 --watch.");
    expect(container.querySelector("[data-task-elapsed]")).toBeNull();
  });

  it("says what it is watching while the row runs, with the latest event", () => {
    const { container } = renderChain([MONITOR], {
      tasks: [monitorRow({ activity: "lint: pass, test: pending" })],
    });

    expect(rowText(container)).toContain("Watching PR 1948 checks…");
    expect(normalized(container.querySelector("[data-task-elapsed]")?.textContent)).toBe("1m");
    expect(container.querySelector("[data-task-activity]")?.textContent).toContain(
      "lint: pass, test: pending",
    );
  });

  it.each([
    ["Completed", "Watched PR 1948 checks."],
    ["Failed", "Couldn't watch PR 1948 checks."],
    ["Cancelled", "Stopped watching PR 1948 checks."],
  ] as const)("reads a %s row from the row, not the step", (state, label) => {
    const { container } = renderChain([MONITOR], {
      tasks: [monitorRow({ state, finishedAt: NOW - 12_000 })],
    });

    expect(rowText(container)).toBe(`${label} 48s`);
  });

  it("opens onto the watched command and a failed row's reason", async () => {
    const { container } = renderChain([MONITOR], {
      tasks: [
        monitorRow({ state: "Failed", finishedAt: NOW, summary: "gh: authentication required" }),
      ],
    });

    await openRow(container);

    const detail = container.querySelector<HTMLElement>("[data-monitor-detail]");

    expect(detail?.textContent).toContain("$ gh pr checks 1948 --watch");
    expect(detail && (await within(detail).findByText("gh: authentication required"))).toBeTruthy();
  });

  it("offers its events once the panel can show them", async () => {
    const withoutNavigation = renderChain([MONITOR], { tasks: [monitorRow()] });

    await openRow(withoutNavigation.container);

    expect(withoutNavigation.container.querySelector("[data-task-actions]")).toBeNull();
    cleanup();

    const showOutput = vi.fn();
    const view = renderChain([MONITOR], { tasks: [monitorRow()], navigation: { showOutput } });

    await openRow(view.container);
    await fireEvent.click(screen.getByRole("button", { name: "Show output" }));

    expect(showOutput).toHaveBeenCalledWith("task-monitor");
  });
});

describe("consecutive subagents", () => {
  it("fold into one group row counting the running ones", async () => {
    const { container } = renderChain([SUBAGENT, SECOND_SUBAGENT], { tasks: [agentRow()] });

    expect(container.querySelectorAll("[data-part-activity]")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Running 1 of 2 subagents…" })).toBeTruthy();

    await openRow(container);

    const detail = container.querySelector<HTMLElement>("[data-subagent-group-detail]");

    expect(detail?.querySelectorAll("[data-part-activity]")).toHaveLength(2);
  });

  it("open a grouped subagent onto the brief its own detail carries", async () => {
    const { container } = renderChain([SUBAGENT, SECOND_SUBAGENT]);

    await openRow(container);

    const detail = container.querySelector<HTMLElement>("[data-subagent-group-detail]");
    const [first, second] = detail?.querySelectorAll<HTMLElement>("[data-part-activity]") ?? [];

    if (!(detail && first && second)) throw new Error("Expected two grouped subagent rows");

    expect(second.tagName).toBe("DIV");

    await fireEvent.click(first);

    expect(await within(detail).findByText(/Count the files in the sandbox/)).toBeTruthy();
  });

  it("stay single when only one ran", () => {
    const { container } = renderChain([SUBAGENT, BACKGROUND_COMMAND, SECOND_SUBAGENT]);

    expect(container.querySelectorAll("[data-part-activity]")).toHaveLength(3);
    expect(container.querySelector("[data-subagent-group-detail]")).toBeNull();
  });
});
