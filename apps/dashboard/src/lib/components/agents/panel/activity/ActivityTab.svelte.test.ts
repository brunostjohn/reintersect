import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { FakeActivityScripts } from "./fakeTaskChunkTransport";
import type { ActivityTabPanel, ActivityTransports } from "./types.ts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import ActivityTestHost from "./ActivityTestHost.test.svelte";
import {
  ACTIVITY_OUTPUT_SCRIPTS,
  CLAUDE_CODE_TASKS,
  REINTERSECT_TASKS,
  STORY_COMMAND_ID,
  STORY_TASK_IDS,
  storyCommandRow,
} from "./activityStoryFixtures";
import { fakeActivityTransports } from "./fakeTaskChunkTransport";

interface ZeroView {
  readonly current: unknown;
  readonly details: unknown;
}

interface RenderOptions {
  readonly tasks?: () => ReadonlyArray<ConversationTask>;
  readonly tasksDetails?: unknown;
  readonly conversationType?: "claudeCode" | "reintersect";
  readonly activityFocus?: ActivityTabPanel["activityFocus"];
  readonly scripts?: FakeActivityScripts;
  readonly transports?: ActivityTransports;
  readonly turnLive?: boolean;
  readonly claimFocus?: () => boolean;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const COMPLETE = { type: "complete" };

const zeroContext = (views: (queryName: string | undefined, args: unknown) => ZeroView) =>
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
        ) => Object.assign(views(queryName, args), { destroy: vi.fn(), updateTTL: vi.fn() }),
      },
    ],
  ]);

const fakePanel = (activityFocus?: ActivityTabPanel["activityFocus"]) => ({
  activityFocus,
  consumeActivityFocus: vi.fn(),
  openActivity: vi.fn(),
  openSubagent: vi.fn(),
  openCommandTerminal: vi.fn(),
});

const renderActivity = ({
  tasks = () => CLAUDE_CODE_TASKS,
  tasksDetails = COMPLETE,
  conversationType = "claudeCode",
  activityFocus,
  scripts = ACTIVITY_OUTPUT_SCRIPTS,
  transports = fakeActivityTransports(scripts),
  turnLive = true,
  claimFocus,
}: RenderOptions = {}) => {
  const panel = fakePanel(activityFocus);

  render(ActivityTestHost, {
    props: {
      surface: "activity",
      panel,
      conversationType,
      transports,
      turnLive,
      ...(claimFocus ? { claimFocus } : {}),
    },
    context: zeroContext((queryName, args) => {
      if (queryName === "ai.conversationTasks") {
        return {
          get current() {
            return tasks();
          },
          details: tasksDetails,
        };
      }

      if (queryName === "ai.conversationRunningTasks") {
        return {
          get current() {
            return tasks().filter(({ state }) => state === "Running");
          },
          details: tasksDetails,
        };
      }

      return {
        current: storyCommandRow((args as { commandId: string }).commandId, "Running"),
        details: COMPLETE,
      };
    }),
  });

  return panel;
};

const rowIds = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-activity-task]")).map(
    (row) => row.dataset.activityTask,
  );

const rowFor = (taskId: string) => {
  const row = document.querySelector<HTMLElement>(`[data-activity-task="${taskId}"]`);

  if (!row) throw new Error(`Expected a row for ${taskId}`);

  return row;
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ActivityTab", () => {
  it("lists running work oldest first, then finished work, with state and latest activity", () => {
    renderActivity();

    expect(rowIds()).toStrictEqual([
      STORY_TASK_IDS.devServer,
      STORY_TASK_IDS.auditSubagent,
      STORY_TASK_IDS.mapSubagent,
    ]);

    const audit = within(rowFor(STORY_TASK_IDS.auditSubagent));

    expect(audit.getByText("Audit the billing webhook retries")).toBeTruthy();
    expect(audit.getByText("Running")).toBeTruthy();
    expect(audit.getByText("Reading src/billing/webhooks.ts")).toBeTruthy();
    expect(within(rowFor(STORY_TASK_IDS.mapSubagent)).getByText("Done")).toBeTruthy();
  });

  it("opens a subagent in its own tab from the Activity tab", async () => {
    const panel = renderActivity();

    await fireEvent.click(
      screen.getByRole("button", { name: "Open subagent: Audit the billing webhook retries" }),
    );

    expect(panel.openSubagent).toHaveBeenCalledWith({
      taskId: STORY_TASK_IDS.auditSubagent,
      description: "Audit the billing webhook retries",
      source: "activity",
    });
  });

  it.each(["BackgroundCommand", "Command"] as const)(
    "shows a %s task's output in place",
    async (kind) => {
      renderActivity({
        tasks: () =>
          CLAUDE_CODE_TASKS.map((task) =>
            task.id === STORY_TASK_IDS.devServer ? { ...task, kind, commandId: null } : task,
          ),
      });

      const toggle = screen.getByRole("button", { name: "Output: pnpm dev --port 3000" });

      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(document.querySelector("[data-task-output]")).toBeNull();

      await fireEvent.click(toggle);

      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(
        rowFor(STORY_TASK_IDS.devServer).querySelector("[data-command-output]"),
      ).not.toBeNull();

      await fireEvent.click(toggle);

      expect(document.querySelector("[data-task-output]")).toBeNull();
    },
  );

  it("expands the task the transcript asked to show, then lets the request go", async () => {
    const panel = renderActivity({
      activityFocus: { taskId: STORY_TASK_IDS.devServer, nonce: 3 },
    });

    expect(
      screen
        .getByRole("button", { name: "Output: pnpm dev --port 3000" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(panel.consumeActivityFocus).toHaveBeenCalledWith(3);
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce());
  });

  it("keeps a row, its open output and the scroll where they are when the task finishes", async () => {
    const tasks = $state({ current: CLAUDE_CODE_TASKS });

    renderActivity({ tasks: () => tasks.current });
    await fireEvent.click(screen.getByRole("button", { name: "Output: pnpm dev --port 3000" }));

    const row = rowFor(STORY_TASK_IDS.devServer);
    const output = row.querySelector("[data-task-output]");

    tasks.current = CLAUDE_CODE_TASKS.map((task) =>
      task.id === STORY_TASK_IDS.devServer
        ? { ...task, state: "Completed" as const, finishedAt: Date.now() }
        : task,
    );
    flushSync();

    expect(rowIds()).toStrictEqual([
      STORY_TASK_IDS.auditSubagent,
      STORY_TASK_IDS.devServer,
      STORY_TASK_IDS.mapSubagent,
    ]);
    expect(rowFor(STORY_TASK_IDS.devServer)).toBe(row);
    expect(row.querySelector("[data-task-output]")).toBe(output);
    expect(output).not.toBeNull();
    expect(
      Array.from(document.querySelectorAll<HTMLElement>("[data-activity-section]")).map((heading) =>
        heading.textContent?.replace(/\s+/g, " ").trim(),
      ),
    ).toStrictEqual(["Running 1", "Finished 2"]);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("names each row by its task and describes it by its state", () => {
    renderActivity();

    const open = screen.getByRole("button", {
      name: "Open subagent: Audit the billing webhook retries",
    });
    const description = document.getElementById(open.getAttribute("aria-describedby") ?? "");

    expect(description?.textContent).toContain("Running");
    expect(description?.querySelector("[data-task-elapsed]")?.textContent?.trim()).toMatch(/^\d/);
  });

  it("moves focus into the list when it opens on a focus request, and only then", () => {
    renderActivity({ claimFocus: () => true });

    expect(document.activeElement).toBe(document.querySelector("[data-activity-tab]"));

    cleanup();
    renderActivity();

    expect(document.activeElement).toBe(document.body);
  });

  it("follows command output only while the work it belongs to is still going", async () => {
    const follows = new Map<string, ReturnType<typeof vi.fn>>();
    const transports: ActivityTransports = {
      output: (target) => () => {
        const follow = vi.fn();

        follows.set(target.kind, follow);

        return { follow, stop: vi.fn() };
      },
    };

    renderActivity({ transports, turnLive: false });
    await fireEvent.click(screen.getByRole("button", { name: "Output: pnpm dev --port 3000" }));

    expect(follows.get("taskOutput")).toHaveBeenLastCalledWith(false);

    cleanup();
    renderActivity({
      tasks: () => REINTERSECT_TASKS,
      conversationType: "reintersect",
      transports,
      turnLive: false,
    });
    await fireEvent.click(
      screen.getByRole("button", { name: "Output: python3 -i scripts/inspect_results.py" }),
    );

    expect(follows.get("commandOutput")).toHaveBeenLastCalledWith(true);
  });

  it("offers a terminal for a running interactive command in a Reintersect session", async () => {
    const panel = renderActivity({
      tasks: () => REINTERSECT_TASKS,
      conversationType: "reintersect",
    });

    expect(rowIds()).toStrictEqual([
      STORY_TASK_IDS.repositorySetup,
      STORY_TASK_IDS.pythonCommand,
      STORY_TASK_IDS.lint,
    ]);
    expect(rowFor(STORY_TASK_IDS.repositorySetup).querySelector("button")).toBeNull();
    expect(rowFor(STORY_TASK_IDS.lint).querySelector("[data-activity-attach-terminal]")).toBeNull();

    await fireEvent.click(
      screen.getByRole("button", {
        name: "Open in terminal: python3 -i scripts/inspect_results.py",
      }),
    );

    expect(panel.openCommandTerminal).toHaveBeenCalledWith({
      commandId: STORY_COMMAND_ID,
      command: "python3 -i scripts/inspect_results.py",
    });
  });

  it("says what shows up here when nothing has run yet", () => {
    renderActivity({ tasks: () => [], conversationType: "reintersect" });

    expect(screen.getByText("Nothing in the background yet")).toBeTruthy();
    expect(
      screen.getByText("Commands and repository setup show up here once Reintersect runs one."),
    ).toBeTruthy();
  });

  it("renders nothing while the tasks load and a retry when they fail", () => {
    renderActivity({ tasks: () => [], tasksDetails: { type: "unknown" } });

    expect(document.body.textContent?.trim()).toBe("");

    cleanup();
    renderActivity({
      tasks: () => [],
      tasksDetails: { type: "error", error: { message: "down" } },
    });

    expect(screen.getByRole("alert").textContent).toContain("Couldn't load activity.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });
});
