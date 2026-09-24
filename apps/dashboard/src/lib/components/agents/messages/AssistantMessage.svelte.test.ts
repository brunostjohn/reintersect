import type { AgentMessageTiming, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationCore } from "$lib/components/agents/conversation";
import type { CodingToolPart, CommandOutput } from "$lib/components/agents/parts/codingActivity";
import type { AllParts } from "$lib/components/agents/parts/types";
import {
  agentErrorPart,
  stepStart,
  textPart,
  toolInvocation,
} from "@reintersect/database/agentFixtures";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AssistantMessage from "$lib/components/agents/messages/AssistantMessage.svelte";
import AssistantMessageTestHost from "$lib/components/agents/messages/AssistantMessageTestHost.svelte";
import { referencedAttachmentIds } from "$lib/components/agents/messages/messageAttachmentReferences";
import { markSendReveal } from "$lib/components/agents/model/sendReveal";
import { COLLAPSIBLE_CLOSE_MS } from "$lib/components/agents/parts/collapsiblePresence.svelte";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";

interface FlagResult {
  key: string;
  enabled: boolean;
}

const posthogMock = vi.hoisted(() => {
  const handlers = new Set<() => void>();
  const results = new Map<string, FlagResult>();

  return {
    handlers,
    results,
    getFeatureFlagResult: vi.fn((key: string) => results.get(key)),
    onFeatureFlags: vi.fn((handler: () => void) => {
      handlers.add(handler);

      return () => handlers.delete(handler);
    }),
  };
});

vi.mock("$lib/posthog", () => ({ posthog: posthogMock }));

vi.mock("$lib/components/agents/messages/messageAttachmentReferences", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./messageAttachmentReferences")>();

  return { referencedAttachmentIds: vi.fn(actual.referencedAttachmentIds) };
});
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/components/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/zero")>()),
  useZero: () => ({ mutate: vi.fn() }),
  useZeroMutation: () => ({
    isPending: false,
    isPendingFor: () => false,
    mutate: vi.fn(),
  }),
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));

vi.mock("$lib/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/constants")>()),
  dev: false,
}));

vi.mock("$lib/components/agents/workingLines/workingLineCatalogue", async () => {
  const { DEFAULT_WORKING_LINE } = await import("$lib/components/agents/workingLines");

  return {
    WORKING_LINES: [
      DEFAULT_WORKING_LINE,
      { key: "yapping", since: 0, active: "Yapping", done: "Yapped" },
    ],
  };
});

class TestResizeObserver {
  disconnect = vi.fn();
  observe = vi.fn();
  unobserve = vi.fn();
}

class TestAnimation {
  currentTime = 0;
  effect = null;
  playState = "finished";

  cancel = vi.fn();

  #onfinish: Animation["onfinish"] = null;

  get onfinish() {
    return this.#onfinish;
  }

  set onfinish(handler: Animation["onfinish"]) {
    this.#onfinish = handler;

    if (handler) {
      queueMicrotask(
        () =>
          this.#onfinish === handler &&
          handler.call(this as unknown as Animation, new Event("finish") as AnimationPlaybackEvent),
      );
    }
  }
}

const searchPart = (state: "input-streaming" | "output-available" = "input-streaming") =>
  ({
    type: "tool-SearchConnectorTools" as const,
    ...toolInvocation({
      state,
      toolCallId: "search-1",
      input: { queries: [{ use_case: "find issues" }] },
      output: { successful: true, error: null, data: {} },
      errorText: "",
    }),
  }) as AllParts;

const reasoningPart = (
  state: "streaming" | "done",
  text = "**Weighing options**\nWe should check both paths.",
) =>
  ({
    type: "reasoning",
    text,
    state,
  }) as AllParts;

const PROSE_REASONING = "Weighing both paths before choosing.\nWe should check both paths.";

const progressUpdatePart = (update: string) =>
  ({
    type: "tool-ReportProgress",
    ...toolInvocation({
      state: "output-available",
      toolCallId: "progress-1",
      input: { update },
      output: { acknowledged: true },
      errorText: "",
    }),
  }) as AllParts;

const runningCommandPart = () =>
  ({
    type: "tool-StartCommand",
    state: "output-available",
    toolCallId: "running-command",
    input: { command: "pnpm dev" },
    output: {
      commandId: "command-1",
      command: "pnpm dev",
      status: "running",
      startedAt: "2026-09-10T12:00:00.000Z",
      totalBytes: 0,
      totalLines: 0,
      omittedBytes: 0,
      omittedLines: 0,
      modelOutputTruncated: false,
    } satisfies CommandOutput,
  }) satisfies CodingToolPart;

const workbenchPart = (state: "input-streaming" | "input-available" = "input-available") =>
  ({
    type: "tool-ConnectorWorkbench" as const,
    ...toolInvocation({
      state,
      toolCallId: "workbench-1",
      input: { thought: "Inspect the data" },
      output: { successful: true, error: null, data: { results: "", stdout: "", stderr: "" } },
      errorText: "",
    }),
  }) as AllParts;

interface MessagePropsOptions {
  parts: (AllParts | CodingToolPart)[];
  messageId?: string;
  status?: "submitted" | "streaming" | "ready" | "error";
  renderedFrom?: "chat" | "zero";
  timing?: AgentMessageTiming;
  isLastMessage?: boolean;
  isLastAssistantMessage?: boolean;
  turnSettled?: boolean;
  isCompactionPending?: boolean;
  conversationId?: string;
}

const messageProps = ({
  parts,
  messageId = "message-1",
  status = "streaming",
  renderedFrom = "chat",
  timing,
  isLastMessage = true,
  isLastAssistantMessage = false,
  turnSettled = false,
  isCompactionPending = false,
  conversationId,
}: MessagePropsOptions) => {
  const message = {
    id: messageId,
    role: "assistant",
    parts,
    ...(timing && { metadata: { timing } }),
  } as AgentUIMessage;

  const core = {
    session: { chat: { status } },
    uiMessages: [message],
    tail: {
      lastRenderedMessage: isLastMessage ? message : undefined,
      lastAssistantMessageId: isLastAssistantMessage ? message.id : undefined,
    },
    turnSettled,
    isCompactionPending,
    feedbackApi: { clear: vi.fn(() => Promise.resolve()), set: vi.fn(() => Promise.resolve()) },
    turnRewrite: { regenerate: vi.fn(), retryReply: vi.fn() },
    conversationId,
    reactionsEnabled: false,
  } as unknown as ConversationCore;

  return { core, message, renderedFrom };
};

beforeEach(() => {
  vi.mocked(referencedAttachmentIds).mockClear();
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: vi.fn(() => new TestAnimation()),
  });
});

afterEach(() => {
  cleanup();
  posthogMock.handlers.clear();
  posthogMock.results.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "animate");
});

const CHAIN_ROW = /Worked for|Worked on it|Working…/;

const summaryTrigger = () => screen.queryByRole("button", { name: CHAIN_ROW });

const shimmering = () => [...document.querySelectorAll(".shimmer")].map((node) => node.textContent);

const stepRoot = (label: string) =>
  screen.getByText(label).closest("[data-part-activity]")?.parentElement as HTMLElement;

const messageRoot = () => document.querySelector(".group.w-full.flex-col") as HTMLElement | null;

const isHeld = () => messageRoot()?.classList.contains("opacity-0") === true;

describe("AssistantMessage chain activity", () => {
  it("skips attachment reference scans until persisted attachments arrive", async () => {
    const initial = messageProps({ parts: [reasoningPart("streaming")] });
    const view = render(AssistantMessage, initial);
    const updated = messageProps({ parts: [reasoningPart("streaming", "More reasoning")] });

    await view.rerender(updated);

    expect(referencedAttachmentIds).not.toHaveBeenCalled();

    await view.rerender({
      ...updated,
      meta: {
        eventId: "event-1",
        createdAt: 1000,
        sortPath: "a",
        attachments: [{ id: "attachment-1", position: 0, fileUpload: null }],
      },
    });

    expect(referencedAttachmentIds).toHaveBeenCalledExactlyOnceWith(updated.message.parts);

    await view.rerender({ ...updated, meta: undefined });

    expect(referencedAttachmentIds).toHaveBeenCalledTimes(1);
  });

  it("routes the in-message error card retry through the rewrite path", async () => {
    const props = messageProps({
      parts: [stepStart(), agentErrorPart({ kind: "provider-overloaded", phase: "failed" })],
      status: "ready",
      renderedFrom: "zero",
      turnSettled: true,
      isLastAssistantMessage: true,
    });
    render(AssistantMessage, props);

    await fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(props.core.turnRewrite.retryReply).toHaveBeenCalledExactlyOnceWith(
      "message-1",
      expect.objectContaining({ kind: "provider-overloaded", phase: "failed" }),
    );
    expect(props.core.turnRewrite.regenerate).not.toHaveBeenCalled();
  });

  it("offers no retry on an error card that is not the last reply", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [stepStart(), agentErrorPart({ kind: "provider-overloaded", phase: "failed" })],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );

    expect(screen.getByTestId("agent-error-card")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("streams open beneath a working row, with no duplicated step", () => {
    render(
      AssistantMessage,
      messageProps({ parts: [searchPart("output-available"), workbenchPart()] }),
    );

    expect(summaryTrigger()?.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Searched for a tool that can find issues.")).toBeTruthy();
    expect(screen.getAllByText("Using workbench to inspect the data…")).toHaveLength(1);
  });

  it("ticks the live row from the chain's own step start and never counts backwards", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(30_000);

    const timing = { startedAt: 10_000, steps: [{ startedAt: 10_000, finishedAt: 10_000 }] };
    const parts = [stepStart(), workbenchPart()];
    const view = render(AssistantMessage, messageProps({ parts, timing }));

    expect(screen.getByRole("button", { name: "Working… (20s)" })).toBeTruthy();

    await vi.advanceTimersByTimeAsync(4000);

    expect(screen.getByRole("button", { name: "Working… (24s)" })).toBeTruthy();

    await view.rerender(
      messageProps({
        parts,
        status: "ready",
        turnSettled: true,
        timing: { ...timing, steps: [{ startedAt: 10_000, finishedAt: 25_000 }] },
      }),
    );

    expect(screen.getByRole("button", { name: "Worked for 24s." })).toBeTruthy();
  });

  it("settles on the number the sender watched rather than the model's own step time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(30_000);

    const anchoredAt = 26_000;
    const parts = [stepStart(anchoredAt), workbenchPart()];
    const view = render(
      AssistantMessage,
      messageProps({
        parts,
        timing: {
          startedAt: anchoredAt,
          steps: [{ startedAt: anchoredAt, finishedAt: anchoredAt }],
        },
      }),
    );

    expect(screen.getByRole("button", { name: /\(4s\)/ })).toBeTruthy();

    await view.rerender(
      messageProps({
        parts,
        status: "ready",
        turnSettled: true,
        timing: {
          startedAt: anchoredAt,
          finishedAt: 30_000,
          steps: [{ startedAt: anchoredAt, finishedAt: 30_000 }],
        },
      }),
    );

    expect(screen.getByRole("button", { name: /for 4s\./ })).toBeTruthy();
  });

  it("rails between steps and draws nothing below the last one", () => {
    const { container } = render(
      AssistantMessage,
      messageProps({ parts: [searchPart("output-available"), workbenchPart()] }),
    );
    const steps = [...container.querySelectorAll("[data-part-activity]")].map(
      (row) => row.parentElement,
    );

    expect(container.querySelectorAll("span[aria-hidden='true']")).toHaveLength(1);
    expect(steps.map((step) => step?.className.includes("pb-0"))).toEqual([false, true]);
  });

  it("collapses into a summary once a text part interrupts the chain", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [searchPart("output-available"), textPart("I found one.")],
      }),
    );

    expect(summaryTrigger()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("reports the measured duration the moment text interrupts an open step", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(30_000);

    const timing = { startedAt: 10_000, steps: [{ startedAt: 10_000, finishedAt: 10_000 }] };
    const parts = [stepStart(), workbenchPart()];
    const view = render(AssistantMessage, messageProps({ parts, timing }));

    await vi.advanceTimersByTimeAsync(9000);

    expect(screen.getByRole("button", { name: "Working… (29s)" })).toBeTruthy();

    await view.rerender(messageProps({ parts: [...parts, textPart("Here you go.")], timing }));

    expect(screen.getByRole("button", { name: "Worked for 29s." })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Chain of Thought/ })).toBeNull();
  });

  it("keeps the trailing chain live while an earlier one shows its summary", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [
          searchPart("output-available"),
          textPart("I found one."),
          stepStart(),
          workbenchPart(),
        ],
      }),
    );

    const [earlier, trailing] = screen.getAllByRole("button", { name: CHAIN_ROW });

    expect(earlier?.getAttribute("aria-expanded")).toBe("false");
    expect(trailing?.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Using workbench to inspect the data…")).toBeTruthy();
  });

  it("settles a chain behind a progress update while the response remains active", () => {
    vi.useFakeTimers();
    vi.setSystemTime(30_000);

    render(
      AssistantMessage,
      messageProps({
        parts: [
          stepStart(10_000),
          reasoningPart("done"),
          progressUpdatePart("The first phase is complete."),
          stepStart(20_000),
          workbenchPart(),
        ],
        timing: {
          startedAt: 10_000,
          steps: [
            { startedAt: 10_000, finishedAt: 10_000 },
            { startedAt: 20_000, finishedAt: 20_000 },
          ],
        },
      }),
    );

    const [completed, active] = screen.getAllByRole("button", { name: CHAIN_ROW });

    expect(completed?.textContent).toContain("Worked on it.");
    expect(completed?.getAttribute("aria-expanded")).toBe("false");
    expect(active?.textContent).toContain("Working… (10s)");
    expect(active?.getAttribute("aria-expanded")).toBe("true");
  });

  it("mounts persisted chains closed but leaves them expandable", async () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [searchPart("output-available")],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );
    const trigger = summaryTrigger();

    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Searched for a tool that can find issues.")).toBeNull();

    await fireEvent.click(trigger as HTMLElement);

    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Searched for a tool that can find issues.")).toBeTruthy();
  });

  it("collapses the active chain when streaming errors", async () => {
    const view = render(AssistantMessage, messageProps({ parts: [workbenchPart()] }));

    expect(summaryTrigger()?.getAttribute("aria-expanded")).toBe("true");

    await view.rerender(
      messageProps({ parts: [workbenchPart()], status: "error", turnSettled: true }),
    );

    expect(summaryTrigger()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("counts both bursts but not the wait when a chain resumes after a question", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [
          stepStart(),
          searchPart("output-available"),
          stepStart(),
          workbenchPart("input-available"),
        ],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
        timing: {
          startedAt: 0,
          finishedAt: 345_000,
          steps: [
            { startedAt: 0, finishedAt: 20_000 },
            { startedAt: 320_000, finishedAt: 345_000 },
          ],
        },
      }),
    );

    expect(screen.getByRole("button", { name: "Worked for 45s." })).toBeTruthy();
  });

  it("reports how long the chain's steps took when the message carries timing", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [stepStart(), searchPart("output-available")],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
        timing: { startedAt: 0, finishedAt: 12_000, steps: [{ startedAt: 0, finishedAt: 12_000 }] },
      }),
    );

    expect(screen.getByRole("button", { name: "Worked for 12s." })).toBeTruthy();
  });
});

describe("AssistantMessage completion transitions", () => {
  const boundaries = [
    { name: "normal text", part: () => textPart("The first phase is complete.") },
    { name: "progress update", part: () => progressUpdatePart("The first phase is complete.") },
  ];

  it.each(["Enter", " "])("reopens and closes a completed chain with the %j key", async (key) => {
    const parts = [stepStart(), reasoningPart("done"), textPart("The phase is complete.")];
    const view = render(
      AssistantMessage,
      messageProps({ parts, status: "ready", turnSettled: true }),
    );
    const trigger = summaryTrigger() as HTMLElement;

    trigger.focus();
    await fireEvent.keyDown(trigger, { key });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    await view.rerender(messageProps({ parts: [...parts], status: "ready", turnSettled: true }));
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    await fireEvent.keyUp(trigger, { key });
    await fireEvent.keyDown(trigger, { key });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it.each(boundaries)("closes a manually reopened active chain at $name", async ({ part }) => {
    vi.useFakeTimers();

    const parts = [stepStart(), workbenchPart()];
    const view = render(AssistantMessage, messageProps({ parts }));
    const trigger = summaryTrigger() as HTMLElement;

    await fireEvent.click(trigger);
    await fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    await view.rerender(messageProps({ parts: [...parts, part()] }));

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await vi.advanceTimersByTimeAsync(COLLAPSIBLE_CLOSE_MS);
    expect(screen.queryByText("Using workbench to inspect the data…")).toBeNull();

    await fireEvent.click(trigger);
    await view.rerender(messageProps({ parts: [...parts, part(), textPart("More detail.")] }));

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it.each(boundaries)(
    "closes a chain with a running command snapshot at $name",
    async ({ part }) => {
      const command = runningCommandPart();
      const parts = [stepStart(), command];
      const view = render(AssistantMessage, messageProps({ parts }));
      const trigger = summaryTrigger() as HTMLElement;

      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      await view.rerender(
        messageProps({ parts: [...parts, part(), stepStart(), workbenchPart()] }),
      );

      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(
        screen.getAllByRole("button", { name: CHAIN_ROW }).at(-1)?.getAttribute("aria-expanded"),
      ).toBe("true");
    },
  );
  it("keeps a manual collapse while new reasoning and tool parts arrive", async () => {
    vi.useFakeTimers();

    const parts = [stepStart(), reasoningPart("streaming")];
    const view = render(AssistantMessage, messageProps({ parts }));
    const trigger = summaryTrigger() as HTMLElement;

    await fireEvent.click(trigger);
    for (const length of [2, 4, 6]) {
      await view.rerender(
        messageProps({
          parts: [
            stepStart(),
            reasoningPart(
              "streaming",
              `**Weighing options**\n${"More reasoning. ".repeat(length)}`,
            ),
            searchPart(),
          ],
        }),
      );

      expect(trigger.getAttribute("aria-expanded")).toBe("false");
    }

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await vi.advanceTimersByTimeAsync(COLLAPSIBLE_CLOSE_MS);
    expect(screen.queryByText("Searching for tools…")).toBeNull();

    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Searching for tools…")).toBeTruthy();
  });

  it.each(boundaries)(
    "preserves a manual reopen while the next chain streams after $name",
    async ({ part }) => {
      const parts = [stepStart(), reasoningPart("done")];
      const view = render(AssistantMessage, messageProps({ parts }));
      const first = summaryTrigger() as HTMLElement;
      const nextParts = () => [
        stepStart(),
        reasoningPart("done"),
        part(),
        stepStart(),
        searchPart(),
      ];

      await view.rerender(messageProps({ parts: nextParts() }));

      expect(first.getAttribute("aria-expanded")).toBe("false");
      await fireEvent.click(first);

      for (const length of [2, 4, 6]) {
        await view.rerender(
          messageProps({
            parts: [
              ...nextParts(),
              reasoningPart("streaming", `**Next phase**\n${"More reasoning. ".repeat(length)}`),
            ],
          }),
        );

        const [completed, active] = screen.getAllByRole("button", { name: CHAIN_ROW });
        expect(completed).toBe(first);
        expect(completed?.getAttribute("aria-expanded")).toBe("true");
        expect(active?.getAttribute("aria-expanded")).toBe("true");
      }
    },
  );

  it.each([
    { name: "text", part: () => textPart(" \n") },
    { name: "progress", part: () => progressUpdatePart(" \n") },
  ])("waits for visible $name content before closing the active chain", async ({ part }) => {
    const parts = [stepStart(), reasoningPart("done")];
    const view = render(AssistantMessage, messageProps({ parts }));
    const trigger = summaryTrigger() as HTMLElement;

    await view.rerender(messageProps({ parts: [...parts, part()] }));

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("button", { name: CHAIN_ROW })).toHaveLength(1);
  });

  it.each([
    { name: "reasoning", part: () => reasoningPart("done") },
    { name: "a running command snapshot", part: runningCommandPart },
  ])("closes $name at final settlement and lets it reopen again", async ({ part }) => {
    vi.useFakeTimers();

    const parts = [stepStart(), part()];
    const view = render(AssistantMessage, messageProps({ parts }));
    const trigger = summaryTrigger() as HTMLElement;

    await fireEvent.click(trigger);
    await fireEvent.click(trigger);
    await view.rerender(messageProps({ parts, status: "ready", turnSettled: true }));

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await vi.advanceTimersByTimeAsync(COLLAPSIBLE_CLOSE_MS);
    expect(document.querySelectorAll("[data-part-activity]")).toHaveLength(0);

    await fireEvent.click(trigger);
    await view.rerender(
      messageProps({ parts, status: "ready", renderedFrom: "zero", turnSettled: true }),
    );

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelectorAll("[data-part-activity]").length).toBeGreaterThan(0);
  });
});

describe("AssistantMessage shimmer liveness", () => {
  it("shimmers the unfinished step while the turn is live", () => {
    render(AssistantMessage, messageProps({ parts: [workbenchPart()] }));

    const label = screen.getByText("Using workbench to inspect the data…");

    expect(label.classList.contains("shimmer")).toBe(true);
  });

  it("renders a stuck step's label without shimmer once the turn settles", async () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [workbenchPart()],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );

    await fireEvent.click(summaryTrigger() as HTMLElement);

    const label = screen.getByText("Using workbench to inspect the data…");

    expect(label.classList.contains("shimmer")).toBe(false);
  });

  it("distinguishes the live step by its shimmer rather than a brighter colour", () => {
    render(AssistantMessage, messageProps({ parts: [stepStart(Date.now()), workbenchPart()] }));

    const root = stepRoot("Using workbench to inspect the data…");

    expect(root.classList.contains("text-muted-foreground")).toBe(true);
    expect(root.classList.contains("text-foreground")).toBe(false);
  });

  it("never shimmers a message that is no longer the tail", async () => {
    render(AssistantMessage, messageProps({ parts: [workbenchPart()], isLastMessage: false }));

    await fireEvent.click(summaryTrigger() as HTMLElement);

    const label = screen.getByText("Using workbench to inspect the data…");

    expect(label.classList.contains("shimmer")).toBe(false);
  });

  it("auto-opens streaming prose reasoning while the turn is live", () => {
    render(
      AssistantMessage,
      messageProps({ parts: [stepStart(), reasoningPart("streaming", PROSE_REASONING)] }),
    );

    const stepTrigger = screen.getByRole("button", { name: /^Thinking…/ });

    expect(stepTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("[data-peek]")).not.toBeNull();
  });

  it("stops force-opening stuck streaming reasoning once the turn settles", async () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [stepStart(), reasoningPart("streaming", PROSE_REASONING)],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );

    await fireEvent.click(summaryTrigger() as HTMLElement);

    const stepTrigger = screen.getByRole("button", { name: /^Thinking…/ });

    expect(stepTrigger.getAttribute("aria-expanded")).toBe("false");

    await fireEvent.click(stepTrigger);

    expect(stepTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("[data-peek]")).toBeNull();
  });
});

describe("AssistantMessage working row", () => {
  const openStep = () => stepStart(Date.now());

  it("shows a shimmering Working… row with no chevron before anything streams in", () => {
    render(AssistantMessage, messageProps({ parts: [openStep()] }));

    expect(summaryTrigger()).toBeNull();
    expect(shimmering()).toEqual(["Working…"]);
  });

  it("hands the shimmer to the newest row once the chain has something in it", async () => {
    const step = openStep();
    const view = render(AssistantMessage, messageProps({ parts: [step] }));

    await view.rerender(messageProps({ parts: [step, searchPart()] }));
    await tick();

    expect(summaryTrigger()?.getAttribute("aria-expanded")).toBe("true");
    expect(shimmering()).toEqual(["Searching for tools…"]);
  });

  it("keeps the shimmer on the newest row rather than an earlier unfinished one", () => {
    render(AssistantMessage, messageProps({ parts: [openStep(), searchPart(), workbenchPart()] }));

    expect(shimmering()).toEqual(["Using workbench to inspect the data…"]);
  });

  it("takes the shimmer back when the chain is collapsed mid-stream", async () => {
    render(AssistantMessage, messageProps({ parts: [openStep(), workbenchPart()] }));

    await fireEvent.click(summaryTrigger() as HTMLElement);

    expect(summaryTrigger()?.getAttribute("aria-expanded")).toBe("false");
    expect(shimmering()).toEqual(["Working…"]);
  });

  it("opens a fresh working row when the model starts another step after text", () => {
    render(AssistantMessage, messageProps({ parts: [textPart("First answer"), openStep()] }));

    expect(screen.getByText("Working…")).toBeTruthy();
  });

  it("reports a duration above a plain answer that needed no chain", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [stepStart(1000), textPart("Straight to the answer.")],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
        timing: {
          startedAt: 1000,
          finishedAt: 3000,
          steps: [{ startedAt: 1000, finishedAt: 3000 }],
        },
      }),
    );

    expect(screen.getByText("Worked for 2s.")).toBeTruthy();
    expect(summaryTrigger()).toBeNull();
  });

  it("renders nothing for a placeholder whose generation never produced anything", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [stepStart(1000)],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );

    expect(screen.queryByText(CHAIN_ROW)).toBeNull();
    expect(shimmering()).toEqual([]);
  });

  it("never runs two shimmers at once", () => {
    render(AssistantMessage, messageProps({ parts: [openStep(), searchPart(), workbenchPart()] }));

    expect(shimmering()).toHaveLength(1);
  });
});

describe("AssistantMessage pending compaction", () => {
  const openStep = () => stepStart(Date.now());

  it("leaves the empty assistant silent while the compaction row is the only signal", () => {
    render(AssistantMessage, messageProps({ parts: [openStep()], isCompactionPending: true }));

    expect(screen.queryByText("Working…")).toBeNull();
    expect(summaryTrigger()).toBeNull();
    expect(shimmering()).toEqual([]);
  });

  it("brings the working row back once the compaction finishes", async () => {
    const parts = [openStep()];
    const view = render(AssistantMessage, messageProps({ parts, isCompactionPending: true }));

    expect(screen.queryByText("Working…")).toBeNull();

    await view.rerender(messageProps({ parts }));

    expect(screen.getByText("Working…")).toBeTruthy();
  });

  it("settles a chain that already streamed content instead of shimmering it", () => {
    render(
      AssistantMessage,
      messageProps({ parts: [openStep(), workbenchPart()], isCompactionPending: true }),
    );

    expect(summaryTrigger()?.getAttribute("aria-expanded")).toBe("false");
    expect(shimmering()).toEqual([]);
  });
});

describe("AssistantMessage halves of a split reply", () => {
  const renderReply = (continuesBelow: boolean) =>
    render(AssistantMessageTestHost, {
      props: {
        ...messageProps({
          parts: [textPart("The first phase is complete.")],
          status: "ready",
          renderedFrom: "zero",
          turnSettled: true,
          isLastAssistantMessage: true,
          conversationId: "convo-1",
        }),
        meta: {
          eventId: "event-1",
          createdAt: 1000,
          sortPath: "a",
          reactions: [
            {
              id: "reaction-1",
              emoji: "🎉",
              member: { id: "member-a", user: { id: "user-a", firstName: "Ada", lastName: "L" } },
            },
          ],
        },
        continuesBelow,
      },
      context: new Map([
        [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-me" }],
      ]),
    });

  it("keeps the action row and the reactions on the reply that ends the turn", () => {
    renderReply(false);

    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /🎉 reaction/ })).toBeTruthy();
  });

  it("drops the action row and the reactions on the half before the split", () => {
    renderReply(true);

    expect(screen.getByText("The first phase is complete.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
    expect(screen.queryByRole("button", { name: /🎉 reaction/ })).toBeNull();
  });
});

describe("AssistantMessage send reveal", () => {
  const openStep = () => stepStart(Date.now());

  it("holds the Working… row for seconds after a send, then reveals it", async () => {
    vi.useFakeTimers();
    markSendReveal({ userMessageId: "user-1", assistantMessageId: "assistant-1" });

    render(AssistantMessage, messageProps({ parts: [openStep()], messageId: "assistant-1" }));

    expect(screen.getByText("Working…")).toBeTruthy();
    expect(isHeld()).toBe(true);

    await vi.advanceTimersByTimeAsync(1999);

    expect(isHeld()).toBe(true);

    await vi.advanceTimersByTimeAsync(1001);

    expect(isHeld()).toBe(false);
  });

  it("leaves a Working… row alone when the turn was not sent from this tab", () => {
    render(AssistantMessage, messageProps({ parts: [openStep()], messageId: "assistant-2" }));

    expect(screen.getByText("Working…")).toBeTruthy();
    expect(isHeld()).toBe(false);
  });

  it("fades in with no elapsed time on the label, then counts up from the reveal", async () => {
    vi.useFakeTimers();
    const startedAt = markSendReveal({
      userMessageId: "user-5",
      assistantMessageId: "assistant-5",
    });
    const holdMs = startedAt - Date.now();

    render(
      AssistantMessage,
      messageProps({ parts: [stepStart(startedAt)], messageId: "assistant-5" }),
    );

    await vi.advanceTimersByTimeAsync(holdMs);

    expect(isHeld()).toBe(false);
    expect(shimmering()[0]).not.toMatch(/\(\d+s\)/);

    await vi.advanceTimersByTimeAsync(1000);

    expect(shimmering()[0]).toMatch(/\(1s\)/);
  });

  it("never holds a chain that already streamed something in", () => {
    markSendReveal({ userMessageId: "user-3", assistantMessageId: "assistant-3" });

    render(
      AssistantMessage,
      messageProps({ parts: [openStep(), workbenchPart()], messageId: "assistant-3" }),
    );

    expect(isHeld()).toBe(false);
  });

  it("releases the hold the moment the model streams, without waiting out the timer", async () => {
    vi.useFakeTimers();
    markSendReveal({ userMessageId: "user-4", assistantMessageId: "assistant-4" });

    const parts = [openStep()];
    const view = render(AssistantMessage, messageProps({ parts, messageId: "assistant-4" }));

    expect(isHeld()).toBe(true);

    await view.rerender(
      messageProps({ parts: [...parts, workbenchPart()], messageId: "assistant-4" }),
    );

    expect(isHeld()).toBe(false);
  });

  it("does not hold a settled message that happens to carry a stale mark", () => {
    markSendReveal({ userMessageId: "user-5", assistantMessageId: "assistant-5" });

    render(
      AssistantMessage,
      messageProps({
        parts: [stepStart(1000), textPart("Done.")],
        messageId: "assistant-5",
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );

    expect(isHeld()).toBe(false);
  });
});

describe("AssistantMessage silly working lines", () => {
  const enableSillyLines = () =>
    posthogMock.results.set("agentsWorkingLineRetarded", {
      key: "agentsWorkingLineRetarded",
      enabled: true,
    });

  it("swaps both the running row and the settled sentence for the message's own line", async () => {
    enableSillyLines();
    vi.useFakeTimers();
    vi.setSystemTime(30_000);

    const timing = { startedAt: 10_000, steps: [{ startedAt: 10_000, finishedAt: 10_000 }] };
    const parts = [stepStart(), workbenchPart()];
    const view = render(AssistantMessage, messageProps({ parts, timing, messageId: "message-1" }));

    expect(screen.getByRole("button", { name: "Yapping… (20s)" })).toBeTruthy();

    await view.rerender(
      messageProps({
        parts,
        status: "ready",
        turnSettled: true,
        messageId: "message-1",
        timing: {
          ...timing,
          finishedAt: 30_000,
          steps: [{ startedAt: 10_000, finishedAt: 30_000 }],
        },
      }),
    );

    expect(screen.getByRole("button", { name: "Yapped for 20s." })).toBeTruthy();
  });

  it("gives two messages their own lines, and keeps the default one honest", () => {
    enableSillyLines();

    render(AssistantMessage, messageProps({ parts: [stepStart(), workbenchPart()] }));
    expect(screen.getByRole("button", { name: /^Yapping…/ })).toBeTruthy();

    cleanup();

    render(
      AssistantMessage,
      messageProps({ parts: [stepStart(), workbenchPart()], messageId: "message-2" }),
    );
    expect(screen.getByRole("button", { name: /^Working…/ })).toBeTruthy();
  });

  it("leaves everyone without the flag on Working", () => {
    render(AssistantMessage, messageProps({ parts: [stepStart(), workbenchPart()] }));

    expect(screen.getByRole("button", { name: /^Working…/ })).toBeTruthy();
  });
});

describe("AssistantMessage resumed stream rebase", () => {
  const timing = { startedAt: 1000, steps: [] } satisfies AgentMessageTiming;

  const resumeFrame = (parts: AllParts[], withTiming = true) =>
    messageProps({
      parts,
      messageId: "assistant-resume",
      status: "submitted",
      ...(withTiming && { timing }),
    });

  const workingRow = () => screen.getByText(/^Working…/);
  const closedChain = () => document.querySelector('[class*="group/chain"][data-state="closed"]');

  it("holds one working row while the resumed stream empties and refills the reply", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1500);

    const view = render(AssistantMessage, resumeFrame([stepStart(1000)]));
    const row = workingRow();

    await view.rerender(resumeFrame([], false));

    expect(workingRow()).toBe(row);
    expect(closedChain()).toBeNull();

    await view.rerender(resumeFrame([stepStart(4000)]));

    expect(workingRow()).toBe(row);
    expect(closedChain()).toBeNull();

    await view.rerender(resumeFrame([stepStart(4000), workbenchPart()]));

    expect(screen.getByRole("button", { name: /^Working…/ })).toBeTruthy();
  });

  it("counts the elapsed label from the turn start across the empty frame", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(6000);

    const view = render(AssistantMessage, resumeFrame([stepStart(1000)]));

    expect(shimmering()[0]).toMatch(/\(5s\)/);

    await view.rerender(resumeFrame([], false));
    await vi.advanceTimersByTimeAsync(2000);

    expect(shimmering()[0]).toMatch(/\(7s\)/);
  });

  it("renders nothing for an empty reply once the turn has settled", () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [],
        messageId: "assistant-abandoned",
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );

    expect(screen.queryByText(/^Working…/)).toBeNull();
  });
});
