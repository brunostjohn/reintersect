import type { ConversationType } from "@reintersect/database/browser";
import type { ConversationTask } from "$lib/components/agents/activity/types";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import ActivityTestHost from "./ActivityTestHost.test.svelte";
import { fakeActivityTransports } from "./fakeTaskChunkTransport";
import SubagentTabPlayground from "./SubagentTabPlayground.svelte";

vi.mock("$lib/components/agents/conversation", async () => ({
  AgentMessageList: (await import("./SubagentListFixture.test.svelte")).default,
}));

interface RenderOptions {
  readonly task?: ConversationTask;
  readonly targetId?: string | null;
  readonly active?: boolean;
  readonly turnLive?: boolean;
  readonly loading?: boolean;
  readonly listed?: boolean;
  readonly conversationType?: ConversationType;
  readonly claimFocus?: () => boolean;
}

interface ZeroContextOptions {
  readonly tasks: ReadonlyArray<ConversationTask>;
  readonly loading: boolean;
  readonly listed: boolean;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const TASK_ID = "task-audit";

const CHILD_ID = "conversation-subagent";

const NOW = Date.now();

const subagent = (fields: Partial<ConversationTask> = {}) =>
  conversationTask({
    id: TASK_ID,
    kind: "Subagent",
    toolCallId: "toolu_audit",
    description: "Audit the billing webhook retries",
    activity: "Reading src/billing/webhooks.ts",
    startedAt: NOW - 90_000,
    updatedAt: NOW - 1000,
    subagentConversationId: CHILD_ID,
    ...fields,
  });

const TASK_QUERIES = new Set(["ai.conversationTasks", "ai.conversationRunningTasks"]);

const currentFor = (
  { tasks, listed }: ZeroContextOptions,
  queryName: string | undefined,
  args: unknown,
) => {
  if (queryName === "ai.conversationTask") {
    return tasks.find(({ id }) => id === (args as { readonly taskId?: string }).taskId);
  }

  return listed && TASK_QUERIES.has(queryName ?? "") ? tasks : [];
};

const zeroContext = (options: ZeroContextOptions) =>
  new Map<unknown, unknown>([
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: { memberId: "member-1", orgId: "organization-1", userId: "user-1" },
        current: {},
        destroyView: vi.fn(),
        materialize: (
          _query: unknown,
          _refetch: unknown,
          _options: unknown,
          args: unknown,
          queryName: string | undefined,
        ) => ({
          current: options.loading ? undefined : currentFor(options, queryName, args),
          details: { type: options.loading ? "unknown" : "complete" },
          destroy: vi.fn(),
          updateTTL: vi.fn(),
        }),
      },
    ],
  ]);

const renderSubagent = ({
  task = subagent(),
  targetId = TASK_ID,
  active = true,
  turnLive = true,
  loading = false,
  listed = true,
  conversationType = "claudeCode",
  claimFocus = () => false,
}: RenderOptions = {}) => {
  const panel = {
    activityFocus: undefined,
    consumeActivityFocus: vi.fn(),
    openActivity: vi.fn(),
    openSubagent: vi.fn(),
    openCommandTerminal: vi.fn(),
  };

  render(ActivityTestHost, {
    props: {
      surface: "subagent",
      panel,
      transports: fakeActivityTransports({}),
      targetId,
      active,
      turnLive,
      conversationType,
      claimFocus,
    },
    context: zeroContext({ tasks: [task], loading, listed }),
  });

  return panel;
};

const list = () => document.querySelector<HTMLElement>("[data-subagent-list]");

const transcript = () => screen.getByRole("region", { name: "What the subagent did" });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SubagentTab", () => {
  it("heads the tab with the description, state and latest activity", () => {
    renderSubagent();

    expect(document.querySelector("[data-subagent-title]")?.textContent?.trim()).toBe(
      "Audit the billing webhook retries",
    );
    expect(document.querySelector("[data-task-state]")?.textContent?.trim()).toBe("Running");
    expect(document.querySelector("[data-task-activity]")?.textContent).toContain(
      "Reading src/billing/webhooks.ts",
    );
  });

  it("finds its subagent after newer tasks push it out of the activity list", () => {
    renderSubagent({ listed: false });

    expect(document.querySelector("[data-subagent-title]")?.textContent?.trim()).toBe(
      "Audit the billing webhook retries",
    );
    expect(list()?.dataset.conversationId).toBe(CHILD_ID);
    expect(screen.queryByText("Subagent not available")).toBeNull();
  });

  it("lists the subagent's own conversation like an agent chat, read only and still working", () => {
    renderSubagent();

    expect(transcript().getAttribute("aria-busy")).toBe("true");
    expect(list()?.dataset).toMatchObject({
      conversationId: CHILD_ID,
      turnPhase: "working",
      canWrite: "false",
      reactions: "false",
      feedback: "false",
      edit: "false",
      regenerate: "false",
      permalinks: "false",
      messageActions: "false",
    });
  });

  it("waits for the chat's agent before listing the subagent", () => {
    renderSubagent({ conversationType: "reintersect" });

    expect(list()).toBeNull();
    expect(screen.queryByText("Nothing was recorded for this subagent.")).toBeNull();
  });

  it("settles the list once the subagent finishes or the turn ends", () => {
    renderSubagent({ task: subagent({ state: "Completed", finishedAt: NOW }) });

    expect(list()?.dataset.turnPhase).toBe("settled");
    expect(transcript().getAttribute("aria-busy")).toBe("false");

    cleanup();
    renderSubagent({ turnLive: false });

    expect(list()?.dataset.turnPhase).toBe("settled");
  });

  it("says nothing was recorded for a finished subagent that never said anything", () => {
    renderSubagent({
      task: subagent({ state: "Completed", finishedAt: NOW, subagentConversationId: null }),
    });

    expect(list()).toBeNull();
    expect(screen.getByText("Nothing was recorded for this subagent.")).toBeTruthy();
  });

  it("stays quiet while a running subagent has not said anything yet", () => {
    renderSubagent({ task: subagent({ subagentConversationId: null }) });

    expect(list()).toBeNull();
    expect(transcript().textContent?.trim()).toBe("");
  });

  it("shows why a subagent failed under its state", () => {
    renderSubagent({
      task: subagent({ state: "Failed", finishedAt: NOW, summary: "Rate limited" }),
    });

    expect(document.querySelector("[data-task-state]")?.textContent?.trim()).toBe("Failed");
    expect(document.querySelector("[data-harness-step-error]")?.textContent).toContain(
      "Rate limited",
    );
  });

  it("moves focus to its heading when it opens on a focus request, and only then", () => {
    renderSubagent({ claimFocus: () => true });

    expect(document.activeElement).toBe(document.querySelector("[data-subagent-title]"));

    cleanup();
    renderSubagent();

    expect(document.activeElement).toBe(document.body);
  });

  it("shows the missing state when the subagent is gone, but not while tasks load", () => {
    renderSubagent({ targetId: "task-gone" });

    expect(screen.getByText("Subagent not available")).toBeTruthy();

    cleanup();
    renderSubagent({ targetId: null });

    expect(screen.getByText("Subagent not available")).toBeTruthy();

    cleanup();
    renderSubagent({ targetId: "task-gone", loading: true });

    expect(screen.queryByText("Subagent not available")).toBeNull();
  });
});

describe("SubagentTab stories", () => {
  it("says nothing was recorded for a subagent without a conversation", () => {
    render(SubagentTabPlayground, { props: { scenario: "empty" } });

    expect(screen.getByText("Nothing was recorded for this subagent.")).toBeTruthy();
    expect(transcript().getAttribute("aria-busy")).toBe("false");
  });

  it("shows the missing state for a subagent that is gone", () => {
    render(SubagentTabPlayground, { props: { scenario: "missing" } });

    expect(screen.getByText("Subagent not available")).toBeTruthy();
  });
});
