import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { FakeChunkScript } from "./fakeTaskChunkTransport";
import type { ActivityTransports, TaskChunkCallbacks, TaskPartChunk } from "./types.ts";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import ActivityTestHost from "./ActivityTestHost.test.svelte";
import { SUBAGENT_TRANSCRIPT } from "./activityStoryFixtures";
import { fakeActivityTransports } from "./fakeTaskChunkTransport";
import SubagentTabPlayground from "./SubagentTabPlayground.svelte";

interface RenderOptions {
  readonly task?: ConversationTask;
  readonly others?: ReadonlyArray<ConversationTask>;
  readonly targetId?: string | null;
  readonly parts?: FakeChunkScript<TaskPartChunk>;
  readonly transports?: ActivityTransports;
  readonly active?: boolean;
  readonly turnLive?: boolean;
  readonly claimFocus?: () => boolean;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const TASK_ID = "task-audit";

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
    ...fields,
  });

const TRANSCRIPT: FakeChunkScript<TaskPartChunk> = {
  kind: "chunks",
  chunks: [
    {
      cursor: 1,
      parts: [
        { type: "step-start" },
        { type: "reasoning", text: "Look at how retries are scheduled", state: "done" },
      ] as unknown as TaskPartChunk["parts"],
    },
    {
      cursor: 2,
      parts: [
        { type: "text", text: "Retries back off twice.", state: "done" },
      ] as unknown as TaskPartChunk["parts"],
    },
  ],
};

const UNSETTLED_READ: FakeChunkScript<TaskPartChunk> = {
  kind: "chunks",
  chunks: [
    {
      cursor: 1,
      parts: [
        { type: "step-start" },
        {
          type: "tool-read",
          toolCallId: "toolu_read",
          state: "input-available",
          providerExecuted: true,
          input: { file_path: "src/billing/webhooks.ts" },
        },
      ] as unknown as TaskPartChunk["parts"],
    },
  ],
};

const partsChunk = (cursor: number, parts: ReadonlyArray<unknown>): TaskPartChunk => ({
  cursor,
  parts: parts as TaskPartChunk["parts"],
});

const readStep = (toolCallId: string, path: string) => ({
  type: "tool-read",
  toolCallId,
  state: "output-available",
  providerExecuted: true,
  input: { file_path: path },
  output: { type: "text", file: { filePath: path, content: "", numLines: 1, startLine: 1 } },
});

const commandStep = (toolCallId: string, command: string) => ({
  type: "tool-bash",
  toolCallId,
  state: "output-available",
  providerExecuted: true,
  input: { command },
  output: { stdout: "", stderr: "", interrupted: false },
});

const revealedSteps = () =>
  Array.from(
    document.querySelectorAll("[data-subagent-steps] .animate-chain-step-reveal"),
    (step) => step.textContent?.replace(/\s+/g, " ").trim(),
  );

const transcriptText = () =>
  document.querySelector("[data-subagent-transcript]")?.textContent?.replace(/\s+/g, " ").trim();

const zeroContext = (tasks: ReadonlyArray<ConversationTask>) =>
  new Map<unknown, unknown>([
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: { memberId: "member-1", orgId: "organization-1", userId: "user-1" },
        current: {},
        destroyView: vi.fn(),
        materialize: () => ({
          current: tasks,
          details: { type: "complete" },
          destroy: vi.fn(),
          updateTTL: vi.fn(),
        }),
      },
    ],
  ]);

const renderSubagent = ({
  task = subagent(),
  others = [],
  targetId = TASK_ID,
  parts = TRANSCRIPT,
  transports = fakeActivityTransports({ parts: { [TASK_ID]: parts } }),
  active = true,
  turnLive = true,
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
    props: { surface: "subagent", panel, transports, targetId, active, turnLive, claimFocus },
    context: zeroContext([task, ...others]),
  });

  return panel;
};

const spyTransports = () => {
  const follow = vi.fn();
  const opened: TaskChunkCallbacks<TaskPartChunk>[] = [];
  const transports: ActivityTransports = {
    parts: () => (callbacks) => {
      opened.push(callbacks);

      return { follow, stop: vi.fn() };
    },
    output: () => () => ({ follow: vi.fn(), stop: vi.fn() }),
  };

  return { follow, opened, transports };
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SubagentTab", () => {
  it("heads the tab with the description, state and latest activity, then the transcript", () => {
    renderSubagent();

    expect(document.querySelector("[data-subagent-title]")?.textContent?.trim()).toBe(
      "Audit the billing webhook retries",
    );
    expect(document.querySelector("[data-task-state]")?.textContent?.trim()).toBe("Running");
    expect(document.querySelector("[data-task-activity]")?.textContent).toContain(
      "Reading src/billing/webhooks.ts",
    );
    expect(screen.getByRole("region", { name: "What the subagent did" })).toBeTruthy();
    expect(document.querySelector("[data-subagent-transcript]")?.textContent).toContain(
      "Retries back off twice.",
    );
  });

  it("lays the subagent's own steps out flat between its replies, without the bookkeeping", () => {
    renderSubagent({
      task: subagent({ state: "Completed", finishedAt: NOW }),
      parts: { kind: "chunks", chunks: SUBAGENT_TRANSCRIPT },
    });

    expect(
      Array.from(document.querySelectorAll("[data-subagent-steps]")).map((steps) =>
        Array.from(steps.querySelectorAll("[data-part-activity]")).map((row) =>
          row.textContent?.replace(/\s+/g, " ").trim(),
        ),
      ),
    ).toStrictEqual([
      [
        "Created spike-notes.md. +1",
        "Reasoned.",
        "Read spike-notes.md.",
        "Ran uname -a && ls -la.",
        "Edited spike-notes.md. +1 −1",
      ],
      ["Reasoned."],
      ["Searched files for “beta”."],
    ]);
    expect(transcriptText()).toContain("I'll use grep through Bash instead.");
    expect(transcriptText()).not.toContain("ToolSearch");
  });

  it("reads a step the subagent is still on as running", () => {
    renderSubagent({ parts: UNSETTLED_READ });

    expect(transcriptText()).toContain("Reading src/billing/webhooks.ts");
  });

  it("reads an unfinished step as stopped once the subagent is no longer running", () => {
    renderSubagent({
      task: subagent({ state: "Cancelled", finishedAt: NOW }),
      parts: UNSETTLED_READ,
    });

    expect(transcriptText()).toContain("Stopped reading src/billing/webhooks.ts");
  });

  it("fades in the steps of the stretch a running subagent is on, and each one that arrives", async () => {
    const { opened, transports } = spyTransports();

    renderSubagent({ transports });
    opened[0]?.onChunks([
      partsChunk(1, [{ type: "step-start" }, readStep("toolu_first", "src/billing/webhooks.ts")]),
    ]);
    opened[0]?.onRead();
    await tick();

    expect(revealedSteps()).toStrictEqual(["Read src/billing/webhooks.ts."]);

    opened[0]?.onChunks([partsChunk(2, [commandStep("toolu_tests", "pnpm test")])]);
    await tick();

    expect(revealedSteps()).toStrictEqual(["Read src/billing/webhooks.ts.", "Ran pnpm test."]);

    opened[0]?.onChunks([
      partsChunk(3, [
        { type: "text", text: "The first pass is clean." },
        { type: "step-start" },
        { type: "reasoning", text: "Check the retry ladder next", state: "done" },
      ]),
    ]);
    await tick();

    expect(revealedSteps()).toStrictEqual([
      "Read src/billing/webhooks.ts.",
      "Ran pnpm test.",
      "Reasoned. Check the retry ladder next",
    ]);
  });

  it("leaves a finished subagent's steps still", async () => {
    const { opened, transports } = spyTransports();

    renderSubagent({ transports, task: subagent({ state: "Completed", finishedAt: NOW }) });
    opened[0]?.onRead();
    opened[0]?.onChunks([
      partsChunk(1, [{ type: "step-start" }, readStep("toolu_first", "src/billing/webhooks.ts")]),
    ]);
    await tick();

    expect(document.querySelectorAll("[data-subagent-steps] [data-part-activity]")).toHaveLength(1);
    expect(revealedSteps()).toStrictEqual([]);
  });

  it("stays quiet while the transcript is still loading", () => {
    renderSubagent({
      task: subagent({ state: "Completed", finishedAt: NOW }),
      parts: { kind: "pending" },
    });

    const transcript = screen.getByRole("region", { name: "What the subagent did" });

    expect(transcript.getAttribute("aria-busy")).toBe("true");
    expect(transcript.textContent?.trim()).toBe("");
  });

  it("polls only while the subagent runs and the tab is showing", () => {
    const running = spyTransports();

    renderSubagent({ transports: running.transports });

    expect(running.follow).toHaveBeenLastCalledWith(true);

    cleanup();

    const hidden = spyTransports();

    renderSubagent({ transports: hidden.transports, active: false });

    expect(hidden.follow).toHaveBeenLastCalledWith(false);

    cleanup();

    const settled = spyTransports();

    renderSubagent({
      transports: settled.transports,
      task: subagent({ state: "Completed", finishedAt: NOW }),
    });

    expect(settled.follow).toHaveBeenLastCalledWith(false);

    cleanup();

    const afterTurn = spyTransports();

    renderSubagent({ transports: afterTurn.transports, turnLive: false });

    expect(afterTurn.follow).toHaveBeenLastCalledWith(false);
  });

  it("opens a finished transcript at its end and keeps following until the reader scrolls up", async () => {
    const observed: Array<() => void> = [];

    class RecordingResizeObserver {
      constructor(callback: () => void) {
        observed.push(callback);
      }

      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }

    vi.stubGlobal("ResizeObserver", RecordingResizeObserver);
    renderSubagent({ task: subagent({ state: "Completed", summary: "Done" }), turnLive: false });
    await tick();

    const transcript = document.querySelector<HTMLElement>("[data-subagent-transcript]");

    if (transcript === null) throw new Error("transcript missing");

    Object.defineProperty(transcript, "scrollHeight", { configurable: true, value: 1200 });
    Object.defineProperty(transcript, "clientHeight", { configurable: true, value: 300 });

    for (const callback of observed) callback();

    expect(transcript.scrollTop).toBe(1200);

    transcript.scrollTop = 100;
    await fireEvent.scroll(transcript);
    Object.defineProperty(transcript, "scrollHeight", { configurable: true, value: 1600 });

    for (const callback of observed) callback();

    expect(transcript.scrollTop).toBe(100);
  });

  it("says nothing was recorded for a finished subagent with no steps", () => {
    renderSubagent({
      task: subagent({ state: "Completed", finishedAt: NOW }),
      parts: { kind: "chunks", chunks: [] },
    });

    expect(screen.getByText("Nothing was recorded for this subagent.")).toBeTruthy();
  });

  it("shows why a subagent failed under what it did", () => {
    renderSubagent({
      task: subagent({ state: "Failed", finishedAt: NOW, summary: "Rate limited" }),
    });

    expect(document.querySelector("[data-task-state]")?.textContent?.trim()).toBe("Failed");
    expect(document.querySelector("[data-harness-step-error]")?.textContent).toContain(
      "Rate limited",
    );
  });

  it("offers a retry when the transcript cannot load", async () => {
    const { follow, opened, transports } = spyTransports();

    renderSubagent({ transports });
    opened[0]?.onFailed();
    await Promise.resolve();

    await fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(follow).toHaveBeenCalledTimes(2);
  });

  it("moves focus to its heading when it opens on a focus request, and only then", () => {
    renderSubagent({ claimFocus: () => true });

    expect(document.activeElement).toBe(document.querySelector("[data-subagent-title]"));

    cleanup();
    renderSubagent();

    expect(document.activeElement).toBe(document.body);
  });

  it("records what is opened from inside a subagent as coming from Activity", async () => {
    const panel = renderSubagent({
      others: [
        conversationTask({
          id: "task-server",
          kind: "BackgroundCommand",
          toolCallId: "toolu_server",
          description: "pnpm dev",
          startedAt: NOW - 30_000,
        }),
      ],
      parts: {
        kind: "chunks",
        chunks: [
          {
            cursor: 1,
            parts: [
              { type: "step-start" },
              {
                type: "tool-bash",
                toolCallId: "toolu_server",
                state: "output-available",
                providerExecuted: true,
                input: {
                  command: "pnpm dev",
                  description: "Start the dev server",
                  run_in_background: true,
                },
                output: {
                  stdout: "",
                  stderr: "",
                  interrupted: false,
                  backgroundTaskId: "b7k2m9q4x",
                },
              },
            ] as unknown as TaskPartChunk["parts"],
          },
        ],
      },
    });

    for (const row of Array.from(document.querySelectorAll<HTMLElement>("[data-part-activity]"))) {
      await fireEvent.click(row);
    }
    await fireEvent.click(screen.getByRole("button", { name: "Show output" }));

    expect(panel.openActivity).toHaveBeenCalledWith({ source: "activity", taskId: "task-server" });
  });

  it("shows the missing state when the subagent is gone", () => {
    renderSubagent({ parts: { kind: "missing" } });

    expect(screen.getByText("Subagent not available")).toBeTruthy();

    cleanup();
    renderSubagent({ targetId: null });

    expect(screen.getByText("Subagent not available")).toBeTruthy();
  });
});

describe("SubagentTab stories", () => {
  it("shows a stopped subagent's unfinished steps as stopped", () => {
    render(SubagentTabPlayground, { props: { scenario: "frozen" } });

    expect(transcriptText()).toContain("Edited spike-notes.md.");
    expect(transcriptText()).toContain("Stopped reading src/billing/webhooks.ts");
    expect(transcriptText()).not.toContain("Reading src/billing/webhooks.ts");
  });

  it("holds an empty, busy transcript while it loads", () => {
    render(SubagentTabPlayground, { props: { scenario: "loading" } });

    const transcript = screen.getByRole("region", { name: "What the subagent did" });

    expect(transcript.getAttribute("aria-busy")).toBe("true");
    expect(transcript.textContent?.trim()).toBe("");
  });

  it("says nothing was recorded once an empty transcript has loaded", () => {
    render(SubagentTabPlayground, { props: { scenario: "empty" } });

    expect(screen.getByText("Nothing was recorded for this subagent.")).toBeTruthy();
    expect(
      screen.getByRole("region", { name: "What the subagent did" }).getAttribute("aria-busy"),
    ).toBe("false");
  });
});
