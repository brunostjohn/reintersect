import type { AgentTaskRow, CodingToolPart } from "./codingActivity";
import type { ChainPart } from "./types";
import { encodeRepositorySetupProgress } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { flushSync, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import CodingToolActivityHarness from "./CodingToolActivityHarness.test.svelte";
import CodingToolDetailHarness from "./CodingToolDetailHarness.test.svelte";
import { previewOf } from "./chainPreviewFixtures";
import { getCodingToolPart } from "./codingActivity";
import {
  codingChainParts,
  codingShowcaseGroups,
  commandControlsPart,
  liveSetupPart,
} from "./codingShowcaseFixtures";
import { MAX_TERMINAL_ROWS, TERMINAL_FALLBACK_ROW_HEIGHT } from "./terminalSession.svelte";

interface TerminalBufferMock {
  baseY: number;
  cursorX: number;
  cursorY: number;
  length: number;
  viewportY: number;
  getLine: () => undefined;
}

const terminalMocks = vi.hoisted(() => ({
  buffers: [] as Array<{ active: TerminalBufferMock }>,
  dispose: vi.fn(),
  options: [] as unknown[],
  reset: vi.fn(),
  resizeListeners: [] as Array<(size: { cols: number; rows: number }) => void>,
  resizes: [] as Array<{ cols: number; rows: number }>,
  scrollListeners: [] as Array<(position: number) => void>,
  scrollToBottom: vi.fn(),
  wheelHandlers: [] as Array<(event: WheelEvent) => boolean>,
  writes: [] as string[],
}));

const memoryCardQuery = vi.hoisted(() => ({
  result: { data: undefined as unknown, isError: false },
}));

vi.mock("@tanstack/svelte-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/svelte-query")>()),
  createQuery: () => memoryCardQuery.result,
}));

vi.mock("@xterm/addon-fit", () => ({
  FitAddon: class FitAddonMock {
    proposeDimensions = () => ({ cols: 80, rows: 1 });
  },
}));

vi.mock("@xterm/xterm", () => ({
  Terminal: class TerminalMock {
    node?: HTMLElement;
    element?: HTMLElement;
    options: Record<string, unknown> = {};
    rows = 18;
    cols = 80;
    buffer = {
      active: {
        baseY: 0,
        cursorX: 0,
        cursorY: 0,
        length: 0,
        viewportY: 0,
        getLine: () => undefined,
      },
    };

    constructor(options: unknown) {
      terminalMocks.options.push(options);
      terminalMocks.buffers.push(this.buffer);
    }

    dispose = terminalMocks.dispose;
    loadAddon = vi.fn();
    reset = terminalMocks.reset;
    scrollToBottom = terminalMocks.scrollToBottom;

    attachCustomWheelEventHandler(handler: (event: WheelEvent) => boolean) {
      terminalMocks.wheelHandlers.push(handler);
    }

    onScroll(listener: (position: number) => void) {
      terminalMocks.scrollListeners.push(listener);

      return { dispose: vi.fn() };
    }

    onResize(listener: (size: { cols: number; rows: number }) => void) {
      terminalMocks.resizeListeners.push(listener);

      return { dispose: vi.fn() };
    }

    open(node: HTMLElement) {
      this.node = node;
      this.element = node;
    }

    resize(cols: number, rows: number) {
      this.cols = cols;
      this.rows = rows;
      terminalMocks.resizes.push({ cols, rows });
      for (const listener of terminalMocks.resizeListeners) listener({ cols, rows });
    }

    write(content: string, complete?: () => void) {
      terminalMocks.writes.push(content);
      this.node?.append(content);
      this.buffer.active.cursorY += content.split("\n").length - 1;
      complete?.();
    }
  },
}));

const UNREMEMBERED_CARD = { enabled: false, narrative: null, facts: [], lastChange: null };
const REMEMBERED_CARD = {
  enabled: true,
  narrative: "The dashboard tests run through the stack Postgres, never a local one.",
  facts: [],
  lastChange: null,
};

const SETUP_STARTED_AT = Date.UTC(2026, 7, 28, 12, 0);

const asyncSetupPart = {
  type: "tool-OpenRepository",
  state: "output-available",
  toolCallId: "open",
  output: {
    repositoryId: "123",
    fullName: "reintersect/reintersect",
    defaultBranch: "dev",
    branch: "reintersect/add-agent-names",
    workDir: "/workspace/reintersect",
    setup: {
      taskId: "task-setup",
      state: "running",
      durationMilliseconds: 0,
      steps: [],
      warnings: [],
    },
  },
} satisfies CodingToolPart;

const zeroContext = (tasks: ReadonlyArray<AgentTaskRow> = []) =>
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

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

class EventSourceMock {
  static instances: EventSourceMock[] = [];

  close = vi.fn();
  onmessage?: (event: MessageEvent<string>) => void;

  constructor() {
    EventSourceMock.instances.push(this);
  }
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  memoryCardQuery.result = { data: UNREMEMBERED_CARD, isError: false };
  EventSourceMock.instances.length = 0;
  terminalMocks.buffers.length = 0;
  terminalMocks.options.length = 0;
  terminalMocks.resizeListeners.length = 0;
  terminalMocks.resizes.length = 0;
  terminalMocks.scrollListeners.length = 0;
  terminalMocks.wheelHandlers.length = 0;
  terminalMocks.writes.length = 0;
  terminalMocks.dispose.mockClear();
  terminalMocks.reset.mockClear();
  terminalMocks.scrollToBottom.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("CodingToolActivity", () => {
  it("shows inline file diffs and green/red line counts", async () => {
    const part = {
      type: "tool-EditFile",
      state: "output-available",
      toolCallId: "edit",
      output: {
        summary: "Edited src/index.ts",
        changes: [
          {
            path: "src/index.ts",
            status: "modified",
            patch:
              "diff --git a/src/index.ts b/src/index.ts\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1 @@\n-old value\n+new value",
            binary: false,
            additions: 1,
            deletions: 1,
          },
        ],
      },
    } satisfies CodingToolPart;

    const { container } = render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(screen.getByRole("button", { name: /Edited index\.ts/ })).toBeTruthy();
    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByText("−1")).toBeTruthy();
    screen.getByRole("button", { name: /Edited index.ts/ }).click();

    await waitFor(() => {
      const diff = container.querySelector('[data-file-diff="src/index.ts"]');

      expect(diff?.shadowRoot?.querySelector("style")).toBeTruthy();
    });
  });

  it("updates one diff renderer in place and cleans it on actual unmount", async () => {
    const part = {
      type: "tool-EditFile",
      state: "output-available",
      toolCallId: "edit",
      output: {
        summary: "Edited src/index.ts",
        changes: [
          {
            path: "src/index.ts",
            status: "modified",
            patch:
              "diff --git a/src/index.ts b/src/index.ts\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1 @@\n-old value\n+new value",
            binary: false,
            additions: 1,
            deletions: 1,
          },
        ],
      },
    } satisfies CodingToolPart;
    const props = { part, partIndex: 0, isLast: true, shimmer: false };
    const rendered = render(CodingToolActivityHarness, { props });

    screen.getByRole("button", { name: /Edited index.ts/ }).click();

    const getDiff = () =>
      rendered.container.querySelector('[data-file-diff="src/index.ts"]') as HTMLElement | null;

    await waitFor(() => expect(getDiff()?.shadowRoot?.querySelectorAll("pre")).toHaveLength(1));
    const initialRenderer = getDiff()?.shadowRoot?.querySelector("pre");

    for (const value of ["newer value", "newest value", "final value"]) {
      const nextPart = {
        ...part,
        output: {
          ...part.output,
          changes: [
            {
              ...part.output.changes[0],
              patch: `diff --git a/src/index.ts b/src/index.ts\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1 @@\n-old value\n+${value}`,
            },
          ],
        },
      } satisfies CodingToolPart;

      await rendered.rerender({ ...props, part: nextPart });
      await waitFor(() => {
        expect(getDiff()?.shadowRoot?.textContent).toContain(value);
        expect(getDiff()?.shadowRoot?.querySelectorAll("pre")).toHaveLength(1);
        expect(getDiff()?.shadowRoot?.querySelector("pre")).toBe(initialRenderer);
      });
    }

    screen.getByRole("button", { name: /Edited index.ts/ }).click();
    screen.getByRole("button", { name: /Edited index.ts/ }).click();

    await waitFor(() => {
      const remounted = rendered.container.querySelector('[data-file-diff="src/index.ts"]');

      expect(remounted?.shadowRoot?.querySelectorAll("pre")).toHaveLength(1);
    });
  });

  it("shows one collapsed expandable repository setup activity", async () => {
    const part = {
      type: "tool-OpenRepository",
      state: "output-available",
      toolCallId: "open",
      output: {
        repositoryId: "123",
        fullName: "reintersect/reintersect",
        defaultBranch: "dev",
        branch: "reintersect/add-agent-names",
        workDir: "/workspace/reintersect",
      },
    } satisfies CodingToolPart;

    const { container } = render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
      context: zeroContext(),
    });

    const activity = screen.getByRole("button", { name: "Opened reintersect/reintersect." });

    expect(activity.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".lucide-github")).toBeTruthy();

    activity.click();

    expect(await screen.findAllByText("reintersect/reintersect")).toBeTruthy();
    expect(screen.getByText("reintersect/add-agent-names")).toBeTruthy();
    expect(screen.queryByText("dev")).toBeNull();
    expect(container.querySelectorAll("[data-repository-setup]")).toHaveLength(1);
  });

  it("renders the repository memory card under an opened repository while setup runs", async () => {
    memoryCardQuery.result = { data: REMEMBERED_CARD, isError: false };
    const part = {
      type: "tool-OpenRepository",
      state: "output-available",
      toolCallId: "open",
      output: {
        repositoryId: "123",
        fullName: "reintersect/reintersect",
        defaultBranch: "dev",
        branch: "reintersect/add-agent-names",
        workDir: "/workspace/reintersect",
        setup: {
          taskId: "task-setup",
          state: "running",
          durationMilliseconds: 4200,
          steps: [],
          warnings: [],
        },
      },
    } satisfies CodingToolPart;

    const { container } = render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: false, shimmer: false },
      context: zeroContext(),
    });

    expect(screen.getByRole("button", { name: "Opened reintersect/reintersect." })).toBeTruthy();
    expect(await screen.findByText(REMEMBERED_CARD.narrative)).toBeTruthy();
    expect(container.querySelector("[data-repository-memory]")).toBeTruthy();
    expect(container.querySelector('span[aria-hidden="true"].absolute')).toBeTruthy();
  });

  it("keeps the repository memory card once setup completed", async () => {
    memoryCardQuery.result = { data: REMEMBERED_CARD, isError: false };
    const part = {
      type: "tool-OpenRepository",
      state: "output-available",
      toolCallId: "open",
      output: {
        repositoryId: "123",
        fullName: "reintersect/reintersect",
        defaultBranch: "dev",
        branch: "reintersect/add-agent-names",
        workDir: "/workspace/reintersect",
        setup: {
          taskId: "task-setup",
          state: "completed",
          durationMilliseconds: 41_900,
          steps: [{ command: "pnpm install --frozen-lockfile", output: "Done in 24.1s\n" }],
          warnings: [],
        },
      },
    } satisfies CodingToolPart;

    const { container } = render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
      context: zeroContext(),
    });

    expect(screen.getByRole("button", { name: "Set up reintersect/reintersect." })).toBeTruthy();
    expect(await screen.findByText(REMEMBERED_CARD.narrative)).toBeTruthy();
    expect(container.querySelector("[data-repository-memory]")).toBeTruthy();
  });

  it("renders duplicate repository setup warnings once", async () => {
    const part = {
      type: "tool-OpenRepository",
      state: "output-available",
      toolCallId: "open",
      output: {
        repositoryId: "123",
        fullName: "reintersect/reintersect",
        defaultBranch: "dev",
        branch: "reintersect/add-agent-names",
        workDir: "/workspace/reintersect",
        setup: {
          taskId: "task-setup",
          state: "completed",
          durationMilliseconds: 1000,
          steps: [],
          warnings: [
            "The build cache couldn't be opened, so setup ran without it.",
            "The build cache couldn't be opened, so setup ran without it.",
          ],
        },
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
      context: zeroContext(),
    });
    screen.getByRole("button", { name: "Set up reintersect/reintersect." }).click();

    expect(
      await screen.findAllByText("The build cache couldn't be opened, so setup ran without it."),
    ).toHaveLength(1);
  });

  it("mounts a setup step terminal only while that step is open", async () => {
    vi.useFakeTimers();
    const steps = ["corepack enable", "pnpm install", "pnpm codegen", "pnpm build", "pnpm test"];
    const part = {
      type: "tool-OpenRepository",
      state: "output-available",
      toolCallId: "open",
      output: {
        repositoryId: "123",
        fullName: "reintersect/reintersect",
        defaultBranch: "dev",
        branch: "reintersect/add-agent-names",
        workDir: "/workspace/reintersect",
        setup: {
          taskId: "task-setup",
          state: "completed",
          durationMilliseconds: 42_000,
          steps: steps.map((command) => ({ command, output: `${command}\nDone.\n` })),
          warnings: [],
        },
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
      context: zeroContext(),
    });
    screen.getByRole("button", { name: "Set up reintersect/reintersect." }).click();
    await vi.advanceTimersByTimeAsync(0);

    const stepTriggers = screen.getAllByRole("button", { name: /pnpm|corepack/ });
    expect(stepTriggers).toHaveLength(5);
    expect(terminalMocks.options).toHaveLength(0);

    stepTriggers[1]?.click();
    await vi.advanceTimersByTimeAsync(0);

    expect(terminalMocks.options).toHaveLength(1);
    expect(terminalMocks.writes.join("")).toContain("pnpm install");

    stepTriggers[1]?.click();
    await vi.advanceTimersByTimeAsync(250);

    expect(terminalMocks.dispose).toHaveBeenCalledTimes(1);
  });

  it("renders a failed tool version check and hides the settled ones", async () => {
    const part = {
      type: "tool-OpenRepository",
      state: "output-available",
      toolCallId: "open",
      output: {
        repositoryId: "123",
        fullName: "reintersect/reintersect",
        defaultBranch: "dev",
        branch: "reintersect/add-agent-names",
        workDir: "/workspace/reintersect",
        setup: {
          taskId: "task-setup",
          state: "completed",
          durationMilliseconds: 12_000,
          steps: [
            { command: "pnpm install", output: "" },
            { command: "command -v 'node' >/dev/null && node --version", output: "v22.20.0\n" },
            {
              command: "command -v 'bun' >/dev/null && bun --version",
              output: "",
              state: "failed",
            },
          ],
          warnings: [],
        },
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
      context: zeroContext(),
    });
    screen.getByRole("button", { name: "Set up reintersect/reintersect." }).click();

    expect(await screen.findByRole("button", { name: /pnpm install/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /bun --version/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /node --version/ })).toBeNull();
  });

  it("streams a running setup task's steps into the card the tool call left empty", async () => {
    render(CodingToolActivityHarness, {
      props: {
        part: asyncSetupPart,
        partIndex: 0,
        isLast: true,
        shimmer: false,
        conversationId: "conversation-1",
      },
      context: zeroContext([
        {
          id: "task-setup",
          state: "Running",
          startedAt: SETUP_STARTED_AT,
          summary: encodeRepositorySetupProgress({
            durationMilliseconds: 41_900,
            steps: [
              { command: "corepack enable", state: "completed", durationMilliseconds: 1200 },
              { command: "pnpm install --frozen-lockfile", state: "running" },
            ],
          }),
        },
      ]),
    });
    screen.getByRole("button", { name: "Setting up reintersect/reintersect…" }).click();

    expect(await screen.findByRole("button", { name: /corepack enable/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /pnpm install --frozen-lockfile/ })).toBeTruthy();
    expect(screen.getByText("1s")).toBeTruthy();
    expect(screen.getByText("Running")).toBeTruthy();
  });

  it("renders nothing for the setup section until the task row is known", async () => {
    const { container } = render(CodingToolActivityHarness, {
      props: {
        part: asyncSetupPart,
        partIndex: 0,
        isLast: true,
        shimmer: false,
        conversationId: "conversation-1",
      },
      context: zeroContext(),
    });
    screen.getByRole("button", { name: "Opened reintersect/reintersect." }).click();

    const card = await waitFor(() => {
      const found = container.querySelector("[data-repository-setup]");
      if (!found) throw new Error("expected the repository card");

      return found;
    });

    expect(card.getAttribute("data-setup-state")).toBeNull();
    expect(card.querySelector("[data-setup-message]")).toBeNull();
    expect(card.querySelector("span.tabular-nums")).toBeNull();
    expect(screen.queryByRole("button", { name: /pnpm/ })).toBeNull();
  });

  it("flips to the completed label with the outcome the task recorded", async () => {
    render(CodingToolActivityHarness, {
      props: {
        part: asyncSetupPart,
        partIndex: 0,
        isLast: true,
        shimmer: false,
        conversationId: "conversation-1",
      },
      context: zeroContext([
        {
          id: "task-setup",
          state: "Completed",
          startedAt: SETUP_STARTED_AT,
          finishedAt: SETUP_STARTED_AT + 136_200,
          summary: "12 setup steps completed in 2m 16s. Toolchain and dependencies are ready.",
        },
      ]),
    });
    screen.getByRole("button", { name: "Set up reintersect/reintersect." }).click();

    expect(await screen.findByText("136.2s")).toBeTruthy();
    expect(
      screen.getByText("12 setup steps completed in 2m 16s. Toolchain and dependencies are ready."),
    ).toBeTruthy();
  });

  it("names the failing step and its output when the setup task failed", async () => {
    const { container } = render(CodingToolActivityHarness, {
      props: {
        part: asyncSetupPart,
        partIndex: 0,
        isLast: true,
        shimmer: false,
        conversationId: "conversation-1",
      },
      context: zeroContext([
        {
          id: "task-setup",
          state: "Failed",
          startedAt: SETUP_STARTED_AT,
          finishedAt: SETUP_STARTED_AT + 12_000,
          summary: 'Setup failed at step "pnpm install". Last output:\nENOENT lockfile\n',
        },
      ]),
    });
    screen.getByRole("button", { name: "Couldn't set up reintersect/reintersect." }).click();

    const message = await waitFor(() => {
      const found = container.querySelector("[data-setup-message]");
      if (!found) throw new Error("expected a setup message");

      return found;
    });

    expect(message.textContent).toContain("pnpm install");
    expect(message.textContent).toContain("ENOENT lockfile");
    expect(container.querySelector('[data-setup-state="failed"]')).toBeTruthy();
  });

  it("reports a lost setup task honestly instead of leaving it running", async () => {
    render(CodingToolActivityHarness, {
      props: {
        part: asyncSetupPart,
        partIndex: 0,
        isLast: true,
        shimmer: false,
        conversationId: "conversation-1",
      },
      context: zeroContext([
        {
          id: "task-setup",
          state: "Lost",
          startedAt: SETUP_STARTED_AT,
          finishedAt: SETUP_STARTED_AT + 900,
          summary: "The setup job stopped unexpectedly. Call OpenRepository again to rerun setup.",
        },
      ]),
    });
    const activity = screen.getByRole("button", {
      name: "Lost track of setting up reintersect/reintersect.",
    });
    activity.click();

    expect(
      await screen.findByText(
        "The setup job stopped unexpectedly. Call OpenRepository again to rerun setup.",
      ),
    ).toBeTruthy();
  });

  it("keeps wheel scrolling inside the terminal at its edges", async () => {
    const part = {
      type: "tool-RunCommand",
      state: "output-available",
      toolCallId: "call",
      input: { command: "pnpm test" },
      output: {
        commandId: "cmd-wheel",
        command: "pnpm test",
        cwd: "/workspace/reintersect",
        status: "completed",
        exitCode: 0,
        startedAt: "2026-08-29T18:00:00.000Z",
        finishedAt: "2026-08-29T18:00:01.000Z",
        output: "ok\n",
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });
    screen.getByRole("button", { name: /Ran pnpm test/ }).click();
    await waitFor(() => expect(terminalMocks.wheelHandlers).toHaveLength(1));

    const plain = new WheelEvent("wheel", { cancelable: true, deltaY: 40 });
    const zoom = new WheelEvent("wheel", { cancelable: true, ctrlKey: true, deltaY: 40 });
    const [handler] = terminalMocks.wheelHandlers;

    expect(handler?.(plain)).toBe(true);
    expect(plain.defaultPrevented).toBe(true);
    expect(handler?.(zoom)).toBe(true);
    expect(zoom.defaultPrevented).toBe(false);
  });

  it("renders each changed file as a separate activity with optional counts", () => {
    const part = {
      type: "tool-EditFile",
      state: "output-available",
      toolCallId: "patch",
      output: {
        summary: "Edited 2 files",
        changes: [
          {
            path: "src/added.ts",
            status: "created",
            patch:
              "diff --git a/src/added.ts b/src/added.ts\nnew file mode 100644\n--- /dev/null\n+++ b/src/added.ts\n@@ -0,0 +1 @@\n+export const added = true;",
            binary: false,
            additions: 1,
            deletions: 0,
          },
          {
            path: "src/removed.ts",
            status: "deleted",
            patch:
              "diff --git a/src/removed.ts b/src/removed.ts\ndeleted file mode 100644\n--- a/src/removed.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-export const removed = true;",
            binary: false,
            additions: 0,
            deletions: 1,
          },
        ],
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(screen.getByRole("button", { name: /added\.ts/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Deleted removed\.ts/ })).toBeTruthy();
    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByText("−1")).toBeTruthy();
    expect(screen.queryByText("+0")).toBeNull();
    expect(screen.queryByText("−0")).toBeNull();
    expect(document.querySelectorAll("[data-part-activity]")).toHaveLength(2);
  });

  it("only shimmers the final file in a multi-file change", () => {
    const part = {
      type: "tool-EditFile",
      state: "output-available",
      toolCallId: "patch",
      output: {
        summary: "Edited 2 files",
        changes: [
          {
            path: "src/first.ts",
            status: "modified",
            patch: "diff --git a/src/first.ts b/src/first.ts\n-old\n+new",
            binary: false,
            additions: 1,
            deletions: 1,
          },
          {
            path: "src/last.ts",
            status: "modified",
            patch: "diff --git a/src/last.ts b/src/last.ts\n-old\n+new",
            binary: false,
            additions: 1,
            deletions: 1,
          },
        ],
      },
    } satisfies CodingToolPart;

    const { container } = render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: true },
    });
    const shimmers = container.querySelectorAll(".shimmer");

    expect(shimmers).toHaveLength(1);
    expect(shimmers[0]?.textContent).toContain("Edited last.ts.");
  });

  it("keeps a running command collapsed until the user expands it", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-28T12:00:03.000Z"));

    const part = {
      type: "tool-StartCommand",
      state: "output-available",
      toolCallId: "command",
      output: {
        commandId: "command-1",
        command: "pnpm dev",
        status: "running",
        startedAt: "2026-08-28T12:00:00.000Z",
        output: "Server ready\n",
        outputTruncated: false,
      },
    } satisfies CodingToolPart;

    const { container } = render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    const activity = screen.getByRole("button", { name: /Running pnpm dev for 3s/ });

    expect(activity.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Server ready")).toBeNull();
    expect(terminalMocks.options).toHaveLength(0);

    activity.click();

    expect(await screen.findByText("Server ready")).toBeTruthy();
    expect(container.querySelector('[data-command-status="running"]')).toBeTruthy();
    expect(terminalMocks.options).toHaveLength(1);
  });

  it("shows a timed-out command distinctly from a failed command", () => {
    const timedOut = {
      type: "tool-RunCommand",
      state: "output-available",
      toolCallId: "timeout",
      output: {
        commandId: "command-timeout",
        command: "pnpm test",
        status: "timedOut",
        startedAt: "2026-08-28T12:00:00.000Z",
        finishedAt: "2026-08-28T12:00:30.000Z",
        outputTruncated: false,
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part: timedOut, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(
      screen.getByRole("button", { name: "Timed out running pnpm test after 30s." }),
    ).toBeTruthy();
    cleanup();

    const failed = {
      ...timedOut,
      toolCallId: "failed",
      output: { ...timedOut.output, commandId: "command-failed", status: "failed" },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part: failed, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(screen.getByRole("button", { name: "Failed to run pnpm test after 30s." })).toBeTruthy();
  });

  it("keeps live command output pinned to its newest line", async () => {
    const part = {
      type: "tool-StartCommand",
      state: "output-available",
      toolCallId: "command",
      output: {
        commandId: "command-1",
        command: "pnpm dev",
        status: "running",
        startedAt: "2026-08-28T12:00:00.000Z",
        outputChunks: [
          { cursor: 16, stream: "Stdout", content: "Server starting\n" },
          { cursor: 36, stream: "Stderr", content: "warning from stderr\n" },
          { cursor: 49, stream: "Stdout", content: "Server ready\n" },
        ],
        outputTruncated: false,
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });
    screen.getByRole("button", { name: /Running pnpm dev/ }).click();

    await waitFor(() => {
      expect(terminalMocks.writes.join("")).toBe(
        "Server starting\nwarning from stderr\nServer ready\n",
      );
      expect(terminalMocks.scrollToBottom).toHaveBeenCalled();
    });

    const output = screen.getByRole("log");
    expect(output.hasAttribute("data-overflow-above")).toBe(false);
    expect(output.hasAttribute("data-overflow-below")).toBe(false);
  });

  it("stops following the tail after the user scrolls up", async () => {
    const part = {
      type: "tool-StartCommand",
      state: "output-available",
      toolCallId: "scrolled",
      output: {
        commandId: "command-scrolled",
        command: "pnpm dev",
        status: "running",
        startedAt: "2026-08-28T12:00:00.000Z",
        outputChunks: [{ cursor: 16, stream: "Stdout", content: "Server starting\n" }],
        outputTruncated: false,
      },
    } satisfies CodingToolPart;
    const props = { part, partIndex: 0, isLast: true, shimmer: false };
    const rendered = render(CodingToolActivityHarness, { props });

    screen.getByRole("button", { name: /Running pnpm dev/ }).click();

    await waitFor(() => {
      expect(terminalMocks.scrollListeners).toHaveLength(1);
      expect(terminalMocks.writes.join("")).toBe("Server starting\n");
    });

    const buffer = terminalMocks.buffers[0]?.active;
    if (!buffer) throw new Error("the terminal mock never opened a buffer");

    buffer.viewportY = 0;
    buffer.baseY = 10;
    terminalMocks.scrollListeners[0]?.(0);
    terminalMocks.scrollToBottom.mockClear();

    const nextPart = {
      ...part,
      output: {
        ...part.output,
        commandId: "command-scrolled-next",
        outputChunks: [
          ...part.output.outputChunks,
          { cursor: 32, stream: "Stdout", content: "Server ready\n" } as const,
        ],
      },
    } satisfies CodingToolPart;

    await rendered.rerender({ ...props, part: nextPart });
    await waitFor(() => expect(terminalMocks.writes.join("")).toContain("Server ready\n"));

    expect(terminalMocks.scrollToBottom).not.toHaveBeenCalled();

    const output = screen.getByRole("log");
    expect(output.hasAttribute("data-overflow-above")).toBe(false);
    expect(output.hasAttribute("data-overflow-below")).toBe(true);
  });

  const outputLines = (count: number) =>
    `${Array.from({ length: count }, (_, index) => `line ${index + 1}`).join("\n")}\n`;
  const sizedCommandPart = (toolCallId: string, output: string) =>
    ({
      type: "tool-RunCommand",
      state: "output-available",
      toolCallId,
      output: {
        commandId: `command-${toolCallId}`,
        command: "pnpm build",
        status: "completed",
        startedAt: "2026-08-28T12:00:00.000Z",
        finishedAt: "2026-08-28T12:00:01.000Z",
        output,
        outputTruncated: false,
      },
    }) satisfies CodingToolPart;
  const surfaceHeight = (container: HTMLElement) =>
    container.querySelector<HTMLElement>(".terminal-surface")?.style.height;

  it("sizes the terminal to its output rows", async () => {
    const rendered = render(CodingToolActivityHarness, {
      props: {
        part: sizedCommandPart("sized", outputLines(6)),
        partIndex: 0,
        isLast: true,
        shimmer: false,
      },
    });
    screen.getByRole("button", { name: /Ran pnpm build/ }).click();

    await waitFor(() => expect(terminalMocks.resizes.at(-1)).toEqual({ cols: 80, rows: 6 }));
    expect(surfaceHeight(rendered.container)).toBe(`${6 * TERMINAL_FALLBACK_ROW_HEIGHT}px`);
  });

  it("caps a long output at the terminal row limit", async () => {
    const rendered = render(CodingToolActivityHarness, {
      props: {
        part: sizedCommandPart("sized-long", outputLines(30)),
        partIndex: 0,
        isLast: true,
        shimmer: false,
      },
    });
    screen.getByRole("button", { name: /Ran pnpm build/ }).click();

    await waitFor(() =>
      expect(terminalMocks.resizes.at(-1)).toEqual({ cols: 80, rows: MAX_TERMINAL_ROWS }),
    );
    expect(surfaceHeight(rendered.container)).toBe(
      `${MAX_TERMINAL_ROWS * TERMINAL_FALLBACK_ROW_HEIGHT}px`,
    );
  });

  it("sends ANSI output through a read-only terminal renderer", async () => {
    const ansiOutput = "\u001b[1mRUN\u001b[0m\rprogress 1\rprogress 2\n";
    const part = {
      type: "tool-RunCommand",
      state: "output-available",
      toolCallId: "ansi-command",
      output: {
        commandId: "command-ansi",
        command: "pnpm test",
        status: "completed",
        startedAt: "2026-08-28T12:00:00.000Z",
        finishedAt: "2026-08-28T12:00:01.000Z",
        output: ansiOutput,
        outputTruncated: false,
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });
    screen.getByRole("button", { name: /Ran pnpm test in 1s/ }).click();

    await waitFor(() => {
      expect(terminalMocks.writes).toEqual([ansiOutput]);
      expect(terminalMocks.options[0]).toMatchObject({
        convertEol: true,
        disableStdin: true,
        screenReaderMode: true,
      });
    });
  });

  it("keeps one command output stream open while snapshots arrive", async () => {
    vi.stubGlobal("EventSource", EventSourceMock);

    const part = {
      type: "tool-StartCommand",
      state: "output-available",
      toolCallId: "stream-command",
      output: {
        commandId: "command-stream",
        command: "pnpm dev",
        status: "running",
        startedAt: "2026-08-28T12:00:00.000Z",
        output: "Starting\n",
        outputTruncated: false,
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: {
        part,
        partIndex: 0,
        isLast: true,
        shimmer: false,
        conversationId: "conversation-1",
      },
    });

    await waitFor(() => expect(EventSourceMock.instances).toHaveLength(1));
    EventSourceMock.instances[0]?.onmessage?.({
      data: JSON.stringify({ ...part.output, output: "Starting\nReady\n" }),
    } as MessageEvent<string>);
    expect(terminalMocks.writes).toHaveLength(0);

    screen.getByRole("button", { name: /Running pnpm dev/ }).click();

    await waitFor(() => {
      expect(terminalMocks.writes.join("")).toContain("Ready\n");
      expect(EventSourceMock.instances).toHaveLength(1);
      expect(EventSourceMock.instances[0]?.close).not.toHaveBeenCalled();
    });
  });

  it("renders draft pull requests as ordinary external links", () => {
    const part = {
      type: "tool-SubmitDraftPullRequest",
      state: "output-available",
      toolCallId: "pr",
      output: {
        repository: "reintersect/app",
        number: 42,
        title: "Add coding tools",
        url: "https://github.com/reintersect/app/pull/42",
        draft: true,
        branch: "reintersect/add-coding-tools",
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(
      screen.getByRole("button", { name: "Opened draft pull request #42: Add coding tools" }),
    ).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "https://github.com/reintersect/app/pull/42",
    );
  });

  it("labels an updated submission with the pull request state instead of Draft", () => {
    const part = {
      type: "tool-SubmitDraftPullRequest",
      state: "output-available",
      toolCallId: "pr-updated",
      output: {
        status: "updated",
        repository: "reintersect/app",
        number: 42,
        title: "Add coding tools",
        url: "https://github.com/reintersect/app/pull/42",
        draft: false,
        state: "open",
        branch: "reintersect/add-coding-tools",
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.queryByText("Draft")).toBeNull();
  });

  it("spells out the state and check results of a pull request it checked", () => {
    const part = {
      type: "tool-CheckPullRequest",
      state: "output-available",
      toolCallId: "pr-status",
      output: {
        repository: "reintersect/app",
        number: 42,
        title: "Add coding tools",
        url: "https://github.com/reintersect/app/pull/42",
        state: "open",
        draft: false,
        branch: "reintersect/add-coding-tools",
        localHeadPublished: true,
        checks: {
          available: true,
          total: 3,
          success: 2,
          failure: 1,
          pending: 0,
          failing: [{ name: "typecheck", conclusion: "startup_failure" }],
        },
        reviews: { approved: 1, changesRequested: 0, commented: 0, latest: [] },
        reviewComments: { count: 0, truncated: false },
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.getByText("1 of 3 checks failed. 1 reviewer approved it.")).toBeTruthy();
    expect(screen.getByText("typecheck: Failed to start")).toBeTruthy();
  });

  it("renders a commit card with its changed files", async () => {
    const part = {
      type: "tool-CommitChanges",
      state: "output-available",
      toolCallId: "commit",
      output: {
        repository: "reintersect/app",
        sha: "d3aeaef8d0c414b8fd6f0b3a629702d3446997fd",
        message: "feat(dashboard): add coding UI showcase",
        filesChanged: 2,
        additions: 12,
        deletions: 3,
        author: { name: "Reintersect Agent", email: "agent@reintersect.com" },
        committedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
        files: [
          {
            path: "src/index.ts",
            status: "modified",
            additions: 9,
            deletions: 3,
            binary: false,
          },
          {
            path: "src/added.ts",
            status: "created",
            additions: 3,
            deletions: 0,
            binary: false,
          },
        ],
        filesTruncated: false,
      },
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    const card = document.querySelector<HTMLElement>("[data-commit-card]");
    expect(card).toBeTruthy();
    if (!card) throw new Error("commit card missing");

    const view = within(card);
    expect(view.getByText("d3aeaef")).toBeTruthy();
    expect(view.getByText("2 files changed")).toBeTruthy();
    expect(view.getByRole("button", { name: "Copy commit hash" })).toBeTruthy();

    view.getByText("feat(dashboard): add coding UI showcase").click();
    await waitFor(() => expect(view.getByText("added.ts")).toBeTruthy());
    expect(view.getByText("index.ts")).toBeTruthy();
  });

  it("renders a commit stored before authorship was captured", () => {
    const part = {
      type: "tool-CommitChanges",
      state: "output-available",
      toolCallId: "legacy-commit",
      output: {
        repository: "reintersect/app",
        sha: "d3aeaef8d0c414b8fd6f0b3a629702d3446997fd",
        message: "chore: an older commit",
        filesChanged: 1,
        additions: 1,
        deletions: 0,
      },
    } as unknown as CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    const card = document.querySelector<HTMLElement>("[data-commit-card]");
    expect(card).toBeTruthy();
    if (!card) throw new Error("commit card missing");

    const view = within(card);
    expect(view.getByText("d3aeaef")).toBeTruthy();
    expect(view.getByText("1 file changed")).toBeTruthy();
    expect(card.textContent).not.toContain("undefined");
    expect(card.textContent).not.toContain("Invalid Date");
    expect(card.querySelector("time")).toBeNull();
  });

  it("renders actionable structured coding failures once expanded", async () => {
    const part = {
      type: "tool-EditFile",
      state: "output-error",
      toolCallId: "stale-edit",
      errorText: JSON.stringify({
        error: {
          _tag: "CodingActionableError",
          code: "STALE_FILE",
          message: "The file changed since it was read.",
          path: "src/index.ts",
          expectedHash: "expected-hash",
          currentHash: "current-hash",
          suggestedRecovery: "Reconcile the current file and retry.",
          correlationId: "edit-correlation",
        },
      }),
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    expect(
      screen.getByText("Couldn't edit the file. The file changed since it was last read."),
    ).toBeTruthy();
    screen
      .getByRole("button", {
        name: "Couldn't edit the file. The file changed since it was last read.",
      })
      .click();
    await waitFor(() => expect(screen.getByText("src/index.ts")).toBeTruthy());
    expect(screen.queryByText("STALE_FILE")).toBeNull();
    expect(document.querySelector("[data-coding-tool-error]")?.getAttribute("title")).toBe(
      "STALE_FILE · edit-correlation",
    );
    expect(screen.getByText("Version read")).toBeTruthy();
    expect(screen.getByText("Version now")).toBeTruthy();
    expect(screen.getByText("expected-hash")).toBeTruthy();
    expect(screen.getByText("current-hash")).toBeTruthy();
    expect(screen.getByText("Support reference: edit-correlation")).toBeTruthy();
  });

  it("names the alternatives a path failure offers without naming the tool contract", async () => {
    const part = {
      type: "tool-ReadFile",
      state: "output-error",
      toolCallId: "missing-path",
      errorText: JSON.stringify({
        error: {
          _tag: "CodingActionableError",
          code: "PATH_NOT_FOUND",
          message: "No file at src/indx.ts.",
          path: "src/indx.ts",
          similarPaths: ["src/index.ts"],
          acceptedForms: ["src/index.ts", "./src/index.ts"],
        },
      }),
    } satisfies CodingToolPart;

    render(CodingToolActivityHarness, {
      props: { part, partIndex: 0, isLast: true, shimmer: false },
    });

    screen.getByRole("button", { name: "No file at src/indx.ts." }).click();

    await waitFor(() => expect(screen.getByText("Similar paths")).toBeTruthy());
    expect(screen.getByText("Allowed values")).toBeTruthy();
    expect(screen.queryByText("Accepted forms")).toBeNull();
    expect(screen.queryByText("PATH_NOT_FOUND")).toBeNull();
    expect(document.querySelector("[data-coding-tool-error]")?.getAttribute("title")).toBe(
      "PATH_NOT_FOUND",
    );
  });
});

const SESSION = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };

const DETAIL_QUERY = "ai.chainItemDetail";

type MaterializeCall = [
  query: unknown,
  refetch: () => void,
  options: unknown,
  args: unknown,
  queryName: string | undefined,
];

class FakeDetailView {
  current = $state.raw<unknown>(undefined);
  details = $state.raw<unknown>({ type: "unknown" });
  destroy = vi.fn();
  updateTTL = vi.fn();
}

const detailZero = () => {
  const view = new FakeDetailView();
  const tasks = {
    current: [],
    details: { type: "complete" },
    destroy: vi.fn(),
    updateTTL: vi.fn(),
  };
  const materialize = vi.fn((...[, , , , queryName]: MaterializeCall) =>
    queryName === DETAIL_QUERY ? view : tasks,
  );
  const preload = vi.fn((_request: unknown, _options: unknown) => ({
    cleanup: vi.fn(),
    complete: new Promise<void>(() => undefined),
  }));
  const destroyView = vi.fn();

  return {
    view,
    preload,
    destroyView,
    context: new Map<unknown, unknown>([
      [
        ZERO_CONTEXT_KEY,
        { clientID: "test", context: SESSION, current: { preload }, destroyView, materialize },
      ],
    ]),
    detailRequests: () =>
      materialize.mock.calls
        .filter(([, , , , queryName]) => queryName === DETAIL_QUERY)
        .map(([, , , args]) => args),
    resolve: (part: CodingToolPart) => {
      view.current = { itemId: "message-1:4", conversationId: "chat-1", part };
      view.details = { type: "complete" };
    },
    fail: () => {
      view.details = {
        type: "error",
        error: { type: "app", message: "The sync connection dropped" },
      };
    },
  };
};

interface StubAnimation {
  cancel: () => void;
  onfinish: (() => void) | null;
  finished: Promise<void>;
}

interface StubMotion {
  keyframes: Keyframe[];
  animation: StubAnimation;
}

const codingPreview = (part: CodingToolPart) =>
  getCodingToolPart(previewOf(part as unknown as ChainPart)) ?? part;

const renderPreview = (part: CodingToolPart, zero = detailZero()) => ({
  zero,
  ...render(CodingToolDetailHarness, {
    props: { part: codingPreview(part), partIndex: 4 },
    context: zero.context,
  }),
});

const PATCH =
  "diff --git a/src/index.ts b/src/index.ts\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1 @@\n-old value\n+new value";

const editedFile = {
  type: "tool-EditFile",
  state: "output-available",
  toolCallId: "edit",
  input: { path: "src/index.ts" },
  output: {
    summary: "Edited src/index.ts",
    changes: [
      {
        path: "src/index.ts",
        status: "modified",
        patch: PATCH,
        binary: false,
        additions: 1,
        deletions: 1,
      },
    ],
  },
} satisfies CodingToolPart;

const completedTests = {
  type: "tool-RunCommand",
  state: "output-available",
  toolCallId: "tests",
  input: { command: "pnpm test" },
  output: {
    commandId: "command-tests",
    command: "pnpm test",
    cwd: "/workspace/reintersect",
    status: "completed",
    exitCode: 0,
    startedAt: "2026-08-29T18:00:00.000Z",
    finishedAt: "2026-08-29T18:00:04.000Z",
    output: "12 tests passed\n",
    totalBytes: 16,
    totalLines: 1,
    omittedBytes: 0,
    omittedLines: 0,
    modelOutputTruncated: false,
  },
} satisfies CodingToolPart;

const chunkedTests = {
  type: "tool-RunCommand",
  state: "output-available",
  toolCallId: "chunked-tests",
  input: { command: "pnpm test" },
  output: {
    commandId: "command-chunked-tests",
    command: "pnpm test",
    cwd: "/workspace/reintersect",
    status: "completed",
    exitCode: 0,
    startedAt: "2026-08-29T18:00:00.000Z",
    finishedAt: "2026-08-29T18:00:04.000Z",
    outputChunks: [
      { cursor: 21, stream: "Stdout", content: "RUN dashboard\n" },
      { cursor: 85, stream: "Stdout", content: "12 tests passed\n" },
    ],
    modelOutputTruncated: false,
  },
} satisfies CodingToolPart;

const commitChanges = {
  type: "tool-CommitChanges",
  state: "output-available",
  toolCallId: "commit",
  output: {
    repository: "reintersect/reintersect",
    sha: "d3aeaef8d0c414b8fd6f0b3a629702d3446997fd",
    message: "feat(dashboard): render coding steps from previews",
    filesChanged: 1,
    additions: 12,
    deletions: 3,
    author: { name: "Reintersect Agent", email: "agent@reintersect.com" },
    committedAt: "2026-08-29T18:00:00.000Z",
    files: [
      {
        path: "src/lib/components/agents/parts/CodingToolActivity.svelte",
        status: "modified",
        additions: 12,
        deletions: 3,
        binary: false,
      },
    ],
    filesTruncated: false,
  },
} satisfies CodingToolPart;

const LONG_COMMAND = [
  "python - <<'EOF'",
  ...Array.from(
    { length: 24 },
    (_, line) => `    print("checking module ${line} for the cache eviction regression")`,
  ),
  "EOF",
].join("\n");

const longCommand = {
  ...completedTests,
  toolCallId: "long-command",
  input: { command: LONG_COMMAND },
  output: { ...completedTests.output, command: LONG_COMMAND },
} satisfies CodingToolPart;

const COMMIT_SHAS = [
  "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "3333333ccccccccccccccccccccccccccccccccc",
] as const;

const commitFiles = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    path: `src/file-${index}.ts`,
    status: "modified" as const,
    additions: 1,
    deletions: 0,
    binary: false,
  }));

interface CommitFixtureOptions {
  sha: string;
  files?: ReturnType<typeof commitFiles>;
}

const commitWith = ({ sha, files = commitFiles(1) }: CommitFixtureOptions) =>
  ({
    ...commitChanges,
    toolCallId: `commit-${sha.slice(0, 7)}`,
    output: {
      ...commitChanges.output,
      sha,
      message: `feat: commit ${sha.slice(0, 7)}`,
      filesChanged: files.length,
      files,
      filesTruncated: false,
    },
  }) satisfies CodingToolPart;

const openedWithSetup = {
  type: "tool-OpenRepository",
  state: "output-available",
  toolCallId: "open",
  output: {
    repositoryId: "123",
    fullName: "reintersect/reintersect",
    defaultBranch: "dev",
    branch: "reintersect/render-previews",
    workDir: "/workspace/reintersect",
    setup: {
      taskId: "task-setup",
      state: "completed",
      durationMilliseconds: 24_100,
      steps: [{ command: "pnpm install --frozen-lockfile", output: "Done in 24.1s\n" }],
      warnings: [],
    },
  },
} satisfies CodingToolPart;

describe("CodingToolActivity item detail", () => {
  it("fetches a previewed patch only when its step opens and holds the row closed until it lands", async () => {
    const { zero, container } = renderPreview(editedFile);
    const step = screen.getByRole("button", { name: /Edited index\.ts/ });

    expect(zero.detailRequests()).toEqual([]);

    step.click();
    await tick();

    expect(zero.detailRequests()).toEqual([{ conversationId: "chat-1", itemId: "message-1:4" }]);
    expect(step.getAttribute("aria-expanded")).toBe("false");
    expect(step.getAttribute("aria-busy")).toBe("true");
    expect(container.querySelector("[data-file-diff]")).toBeNull();

    zero.resolve(editedFile);

    await waitFor(() => expect(step.getAttribute("aria-expanded")).toBe("true"));
    expect(step.getAttribute("aria-busy")).toBeNull();
    await waitFor(() => {
      const diff = container.querySelector('[data-file-diff="src/index.ts"]');

      expect(diff?.shadowRoot?.textContent).toContain("new value");
    });
  });

  it("keeps the fetched patch while the step closes", async () => {
    const motions: StubMotion[] = [];

    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value(keyframes: Keyframe[]) {
        const animation: StubAnimation = {
          cancel: vi.fn(),
          onfinish: null,
          finished: new Promise<void>(() => undefined),
        };

        motions.push({ keyframes, animation });

        return animation;
      },
    });

    try {
      const { zero, container } = renderPreview(editedFile);
      const step = screen.getByRole("button", { name: /Edited index\.ts/ });

      step.click();
      zero.resolve(editedFile);
      await waitFor(() => expect(step.getAttribute("aria-expanded")).toBe("true"));

      step.click();
      await tick();

      expect(step.getAttribute("aria-expanded")).toBe("false");
      expect(zero.destroyView).not.toHaveBeenCalled();
      expect(container.querySelector('[data-file-diff="src/index.ts"]')).toBeTruthy();

      const closing = motions.findLast(({ keyframes }) => keyframes.at(-1)?.height === "0px");

      expect(closing).toBeDefined();

      closing?.animation.onfinish?.();
      flushSync();

      await waitFor(() => expect(zero.destroyView).toHaveBeenCalledTimes(1));
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "animate");
    }
  });

  it("keeps a long command's one-line label when its detail loads", async () => {
    const { zero } = renderPreview(longCommand);
    const step = screen.getByRole("button", { name: /^Ran python/ });
    const label = step.textContent?.replace(/\s+/gu, " ").trim();

    expect(label).toContain("…");
    expect(label).not.toContain("module 23");

    step.click();
    await tick();
    zero.resolve(longCommand);

    await waitFor(() => expect(step.getAttribute("aria-expanded")).toBe("true"));
    expect(step.textContent?.replace(/\s+/gu, " ").trim()).toBe(label);
    expect(
      Array.from(step.querySelectorAll("[title]"), (node) => node.getAttribute("title")),
    ).toContain(LONG_COMMAND);
  });

  it("renders a previewed command's persisted output from its detail", async () => {
    const { zero } = renderPreview(completedTests);
    const step = screen.getByRole("button", { name: /Ran pnpm test in 4s/ });

    step.click();
    await tick();

    expect(step.getAttribute("aria-expanded")).toBe("false");
    expect(terminalMocks.writes).toEqual([]);

    zero.resolve(completedTests);

    await waitFor(() => expect(step.getAttribute("aria-expanded")).toBe("true"));
    await waitFor(() => expect(terminalMocks.writes.join("")).toContain("12 tests passed"));
  });

  it("replays a previewed command's persisted output chunks once its detail lands", async () => {
    const { zero } = renderPreview(chunkedTests);
    const step = screen.getByRole("button", { name: /Ran pnpm test in 4s/ });

    step.click();
    zero.resolve(chunkedTests);

    expect(await screen.findByRole("log", { name: "Command output" })).toBeTruthy();
    await waitFor(() => expect(terminalMocks.writes.join("")).toContain("12 tests passed"));
    expect(screen.queryByText("The command produced no output.")).toBeNull();
  });

  it("opens a previewed commit card at once without asking for its detail", async () => {
    const { zero, container } = renderPreview(commitChanges);
    const step = screen.getByRole("button", { name: /Committed d3aeaef/ });

    await tick();

    expect(zero.detailRequests()).toEqual([]);
    expect(step.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector("[data-commit-card]")).not.toBeNull();
    expect(await screen.findByText("+12")).toBeTruthy();
    expect(screen.getByText("1 file changed")).toBeTruthy();
  });

  it("renders a chain of commit cards open from their previews without a detail query", async () => {
    const zero = detailZero();

    for (const [index, sha] of COMMIT_SHAS.entries()) {
      render(CodingToolDetailHarness, {
        props: { part: codingPreview(commitWith({ sha })), partIndex: index },
        context: zero.context,
      });
    }

    await tick();

    expect(document.querySelectorAll("[data-commit-card]")).toHaveLength(3);
    for (const step of screen.getAllByRole("button", { name: /^Committed/ })) {
      expect(step.getAttribute("aria-expanded")).toBe("true");
    }
    expect(zero.detailRequests()).toEqual([]);
  });

  it("asks for one detail when a file's diff opens beside commit cards", async () => {
    const zero = detailZero();

    for (const [index, sha] of COMMIT_SHAS.entries()) {
      render(CodingToolDetailHarness, {
        props: { part: codingPreview(commitWith({ sha })), partIndex: index },
        context: zero.context,
      });
    }
    render(CodingToolDetailHarness, {
      props: { part: codingPreview(editedFile), partIndex: 4 },
      context: zero.context,
    });

    screen.getByRole("button", { name: /Edited index\.ts/ }).click();
    await tick();

    expect(zero.detailRequests()).toEqual([{ conversationId: "chat-1", itemId: "message-1:4" }]);
  });

  it("notes a cut file list and loads the rest only when asked", async () => {
    const manyFiles = commitWith({ sha: COMMIT_SHAS[0], files: commitFiles(15) });
    const { zero, container } = renderPreview(manyFiles);

    const card = container.querySelector<HTMLElement>("[data-commit-card]");

    if (card === null) throw new Error("expected the commit card to render open");

    within(card)
      .getByRole("button", { name: new RegExp(manyFiles.output.message) })
      .click();
    await tick();

    expect(container.querySelector("[data-commit-files-truncated]")?.textContent?.trim()).toBe(
      "Showing the first 12 of 15 files.",
    );
    expect(zero.detailRequests()).toEqual([]);

    screen.getByRole("button", { name: "Show all files" }).click();
    await tick();

    expect(zero.detailRequests()).toEqual([{ conversationId: "chat-1", itemId: "message-1:4" }]);

    zero.resolve(manyFiles);

    await waitFor(() =>
      expect(container.querySelector("[data-commit-files-truncated]")).toBeNull(),
    );
    expect(screen.queryByRole("button", { name: "Show all files" })).toBeNull();
    expect(screen.getByTitle("src/file-14.ts")).toBeTruthy();
  });

  it("shows a previewed setup step's output once the repository detail lands", async () => {
    const { zero } = renderPreview(openedWithSetup);
    const step = screen.getByRole("button", { name: "Set up reintersect/reintersect." });

    step.click();
    await tick();

    expect(step.getAttribute("aria-expanded")).toBe("false");

    zero.resolve(openedWithSetup);

    const setupStep = await screen.findByRole("button", { name: /pnpm install --frozen-lockfile/ });

    setupStep.click();

    await waitFor(() => expect(terminalMocks.writes.join("")).toContain("Done in 24.1s"));
  });

  it("leaves a previewed step closed when its detail fails", async () => {
    const { zero } = renderPreview(editedFile);
    const step = screen.getByRole("button", { name: /Edited index\.ts/ });

    step.click();
    zero.fail();
    await tick();

    expect(step.getAttribute("aria-expanded")).toBe("false");
    expect(step.getAttribute("aria-busy")).toBeNull();
  });

  it("says when a step's detail failed to load and asks again on Try again", async () => {
    const { zero } = renderPreview(editedFile);
    const step = screen.getByRole("button", { name: /Edited index\.ts/ });

    expect(screen.getByRole("status").textContent?.trim()).toBe("");

    step.click();
    zero.fail();
    await tick();

    expect(screen.getByRole("status").textContent).toContain("Couldn't load the details.");

    screen.getByRole("button", { name: "Try again" }).click();
    await tick();

    expect(zero.detailRequests()).toHaveLength(2);

    zero.resolve(editedFile);

    await waitFor(() => expect(step.getAttribute("aria-expanded")).toBe("true"));
    expect(screen.getByRole("status").textContent?.trim()).toBe("");
  });

  it("shows a command's full working directory and labels its download", async () => {
    render(CodingToolActivityHarness, {
      props: { part: completedTests, partIndex: 4, isLast: true, shimmer: false },
      context: detailZero().context,
    });

    screen.getByRole("button", { name: /Ran pnpm test in 4s/ }).click();

    const cwd = await screen.findByTitle("/workspace/reintersect");

    expect(cwd.classList.contains("break-all")).toBe(true);
    expect(cwd.classList.contains("truncate")).toBe(false);
    expect(screen.getByRole("button", { name: "Download output" })).toBeTruthy();
  });

  it("cancels the open with a second click while the detail loads", async () => {
    const { zero } = renderPreview(editedFile);
    const step = screen.getByRole("button", { name: /Edited index\.ts/ });

    step.click();
    await tick();
    step.click();
    await tick();

    expect(step.getAttribute("aria-busy")).toBeNull();

    zero.resolve(editedFile);
    await tick();

    expect(step.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes a failed step on the next click and asks for its detail again on the one after", async () => {
    const { zero } = renderPreview(editedFile);
    const step = screen.getByRole("button", { name: /Edited index\.ts/ });

    step.click();
    zero.fail();
    await tick();
    step.click();
    await tick();

    expect(step.getAttribute("aria-expanded")).toBe("false");

    await waitFor(() => expect(zero.destroyView).toHaveBeenCalledTimes(1));

    step.click();
    await tick();

    expect(zero.detailRequests()).toHaveLength(2);

    zero.resolve(editedFile);

    await waitFor(() => expect(step.getAttribute("aria-expanded")).toBe("true"));
  });

  it("warms the detail while the pointer or focus rests on a step", async () => {
    const { zero } = renderPreview(editedFile);

    await fireEvent.focusIn(screen.getByRole("button", { name: /Edited index\.ts/ }));

    expect(zero.preload).toHaveBeenCalledTimes(1);
    expect(zero.preload.mock.calls[0]?.[0]).toMatchObject({
      args: { conversationId: "chat-1", itemId: "message-1:4" },
    });
    expect(zero.detailRequests()).toEqual([]);
  });
});

const PARITY_NOW = new Date("2026-08-29T18:10:00.000Z");

const collapsedRows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-part-activity]"), (row) => ({
    label: row.textContent?.replace(/\s+/gu, " ").trim(),
    expandable: row.tagName === "BUTTON",
    icon: row.querySelector("[data-activity-icon] svg")?.getAttribute("class"),
  }));

const fullRows = (part: CodingToolPart) => {
  const { container, unmount } = render(CodingToolActivityHarness, {
    props: { part, partIndex: 4, isLast: true, shimmer: false },
    context: detailZero().context,
  });
  const rows = collapsedRows(container);

  unmount();

  return rows;
};

const previewRows = (part: CodingToolPart) => {
  const { container, unmount } = renderPreview(part);
  const rows = collapsedRows(container);

  unmount();

  return rows;
};

const parityCases = [
  ...codingShowcaseGroups.flatMap(({ title, items }) =>
    items.map(({ label, part }) => ({ name: `${title}: ${label}`, part })),
  ),
  ...codingChainParts.map((part) => ({ name: `Chain: ${part.type}`, part })),
  { name: "Command controls", part: commandControlsPart },
  { name: "Live setup", part: liveSetupPart },
  { name: "Long multi-line command", part: longCommand },
];

describe("CodingToolActivity collapsed preview parity", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(PARITY_NOW);
  });

  it.each(parityCases)("renders $name identically from its preview", ({ part }) => {
    expect(previewRows(part)).toEqual(fullRows(part));
  });
});
