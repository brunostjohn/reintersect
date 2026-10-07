import type { ActivityNavigation, ConversationTask } from "$lib/components/agents/activity/types";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_CALL_TASKS, CLAUDE_MESSAGES, CODEX_CALLS } from "./agentCallStoryFixtures";
import TaskChainTestHost from "./TaskChainTestHost.test.svelte";

interface HostOptions {
  readonly tasks?: ReadonlyArray<ConversationTask>;
  readonly navigation?: ActivityNavigation;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const renderChain = (parts: ReadonlyArray<unknown>, { tasks = [], navigation }: HostOptions = {}) =>
  render(TaskChainTestHost, {
    props: { parts, tasks, turnLive: false, ...(navigation ? { navigation } : {}) },
  });

const normalized = (value: string | null | undefined) => value?.replace(/\s+/g, " ").trim();

const rowText = (container: HTMLElement, index = 0) =>
  normalized(container.querySelectorAll("[data-part-activity]")[index]?.textContent);

const openRow = async (container: HTMLElement, index = 0) => {
  const row = container.querySelectorAll<HTMLElement>("[data-part-activity]")[index];

  if (!row) throw new Error("Expected a chain row to open");

  await fireEvent.click(row);
};

const detailOf = (container: HTMLElement) => {
  const detail = container.querySelector<HTMLElement>("[data-agent-call-detail]");

  if (!detail) throw new Error("Expected the row's detail to be open");

  return detail;
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a Claude Code message to a subagent", () => {
  it("names the subagent from its task row and opens its conversation", async () => {
    const openSubagent = vi.fn();
    const { container } = renderChain([CLAUDE_MESSAGES.sent], {
      tasks: AGENT_CALL_TASKS.claude,
      navigation: { openSubagent },
    });

    expect(rowText(container)).toBe("Messaged the subagent to audit the webhook retries.");

    await openRow(container);

    expect(
      await within(detailOf(container)).findByText(/what happens when the retry cap is hit/u),
    ).toBeTruthy();

    await fireEvent.click(
      await screen.findByRole("button", { name: "Open subagent: Audit the webhook retries" }),
    );

    expect(openSubagent).toHaveBeenCalledWith("task-audit-retries");
  });

  it("reads a failed send as not delivered and shows why", async () => {
    const { container } = renderChain([CLAUDE_MESSAGES.undelivered], {
      tasks: AGENT_CALL_TASKS.claudeStopped,
    });

    expect(rowText(container)).toBe("Couldn't message the subagent to audit the webhook retries.");

    await openRow(container);

    expect(normalized(container.querySelector("[data-harness-step-error]")?.textContent)).toBe(
      "Agent was stopped by the user.",
    );
  });

  it("never shows the raw agent id when no task row matches", async () => {
    const openSubagent = vi.fn();
    const { container } = renderChain([CLAUDE_MESSAGES.sent], { navigation: { openSubagent } });

    expect(rowText(container)).toBe("Messaged a subagent.");

    await openRow(container);

    expect(container.querySelector("[data-task-actions]")).toBeNull();
    expect(container.textContent).not.toContain("abaab2e3eec37b986");
  });
});

describe("Codex's subagent tools", () => {
  it("gives Codex's spawn the subagent row", () => {
    const { container } = renderChain([CODEX_CALLS.spawn], {
      tasks: AGENT_CALL_TASKS.codexFinished,
    });

    expect(rowText(container)).toMatch(/^Ran a subagent to map where invoices are created\./u);
  });

  it("names the one subagent a wait was for and shows its reply", async () => {
    const { container } = renderChain([CODEX_CALLS.waitedOne], {
      tasks: AGENT_CALL_TASKS.codexFinished,
    });

    expect(rowText(container)).toBe("Waited for the subagent to map where invoices are created.");

    await openRow(container);

    expect(
      await within(detailOf(container)).findByText(/checkout webhook and the monthly billing job/u),
    ).toBeTruthy();
  });

  it("lists each subagent of a wider wait with its state and its own Open", async () => {
    const openSubagent = vi.fn();
    const { container } = renderChain([CODEX_CALLS.waitedThree], {
      tasks: AGENT_CALL_TASKS.codexFinished,
      navigation: { openSubagent },
    });

    expect(rowText(container)).toBe("Waited for 3 subagents.");

    await openRow(container);

    const agents = [...container.querySelectorAll<HTMLElement>("[data-agent-call-agent]")];

    expect(agents.map((agent) => normalized(agent.querySelector("p")?.textContent))).toStrictEqual([
      "Map where invoices are created Finished",
      "Check the refund flow Running",
      "List the billing env vars Failed",
    ]);

    await fireEvent.click(
      await screen.findByRole("button", { name: "Open subagent: Check the refund flow" }),
    );

    expect(openSubagent).toHaveBeenCalledWith("task-check-refunds");
  });

  it("says when a wait timed out", () => {
    const { container } = renderChain([CODEX_CALLS.timedOut], { tasks: AGENT_CALL_TASKS.codex });

    expect(rowText(container)).toBe("Timed out waiting for 2 subagents.");
  });
});
