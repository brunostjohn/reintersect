import type { AgentMessageTiming, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationCore } from "$lib/components/agents/conversation";
import type { AllParts } from "$lib/components/agents/parts/types";
import { stepStart, textPart, toolInvocation } from "@reintersect/database/agentFixtures";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AssistantMessage from "$lib/components/agents/messages/AssistantMessage.svelte";
import { markSendReveal } from "$lib/components/agents/model/sendReveal";
import { HEIGHT_PIN_REARM_MS } from "$lib/components/agents/parts/heightPin";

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
  static instances: TestResizeObserver[] = [];

  disconnect = vi.fn();
  observe = vi.fn();
  unobserve = vi.fn();

  readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    TestResizeObserver.instances.push(this);
  }
}

const rootHeight = { current: 0 };

const resizeRootTo = (height: number) => {
  rootHeight.current = height;

  const [observer] = TestResizeObserver.instances;
  observer?.callback([], observer as unknown as ResizeObserver);
};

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
    type: "tool-COMPOSIO_SEARCH_TOOLS" as const,
    ...toolInvocation({
      state,
      toolCallId: "search-1",
      input: { queries: [{ use_case: "find issues" }] },
      output: { successful: true, error: null, data: {} },
      errorText: "",
    }),
  }) as AllParts;

const reasoningPart = (state: "streaming" | "done") =>
  ({
    type: "reasoning",
    text: "**Weighing options**\nWe should check both paths.",
    state,
  }) as AllParts;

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

const workbenchPart = (state: "input-streaming" | "input-available" = "input-available") =>
  ({
    type: "tool-COMPOSIO_REMOTE_WORKBENCH" as const,
    ...toolInvocation({
      state,
      toolCallId: "workbench-1",
      input: { thought: "Inspect the data" },
      output: { successful: true, error: null, data: { results: "", stdout: "", stderr: "" } },
      errorText: "",
    }),
  }) as AllParts;

interface MessagePropsOptions {
  parts: AllParts[];
  messageId?: string;
  status?: "submitted" | "streaming" | "ready" | "error";
  renderedFrom?: "chat" | "zero";
  timing?: AgentMessageTiming;
  isLastMessage?: boolean;
  turnSettled?: boolean;
  isCompactionPending?: boolean;
}

const messageProps = ({
  parts,
  messageId = "message-1",
  status = "streaming",
  renderedFrom = "chat",
  timing,
  isLastMessage = true,
  turnSettled = false,
  isCompactionPending = false,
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
      lastAssistantMessageId: undefined,
    },
    turnSettled,
    isCompactionPending,
    feedbackApi: { clear: vi.fn(() => Promise.resolve()), set: vi.fn(() => Promise.resolve()) },
    turnRewrite: { regenerate: vi.fn() },
    conversationId: undefined,
    reactionsEnabled: false,
  } as unknown as ConversationCore;

  return { core, message, renderedFrom };
};

beforeEach(() => {
  TestResizeObserver.instances = [];
  rootHeight.current = 0;
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
    () => rootHeight.current,
  );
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

  it("auto-opens streaming reasoning while the turn is live", () => {
    render(AssistantMessage, messageProps({ parts: [stepStart(), reasoningPart("streaming")] }));

    const stepTrigger = screen.getByRole("button", {
      name: /Thinking about weighing options/,
    });

    expect(stepTrigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("stops force-opening stuck streaming reasoning once the turn settles", async () => {
    render(
      AssistantMessage,
      messageProps({
        parts: [stepStart(), reasoningPart("streaming")],
        status: "ready",
        renderedFrom: "zero",
        turnSettled: true,
      }),
    );

    await fireEvent.click(summaryTrigger() as HTMLElement);

    const stepTrigger = screen.getByRole("button", {
      name: /Thinking about weighing options/,
    });

    expect(stepTrigger.getAttribute("aria-expanded")).toBe("false");

    await fireEvent.click(stepTrigger);

    expect(stepTrigger.getAttribute("aria-expanded")).toBe("true");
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

describe("AssistantMessage height pin", () => {
  const liveParts = () => [stepStart(), reasoningPart("done")];
  const reasoningTrigger = () => screen.getByRole("button", { name: /weighing options/i });

  it("ratchets the floor upward only", () => {
    render(AssistantMessage, messageProps({ parts: liveParts() }));

    resizeRootTo(94);
    expect(messageRoot()?.style.minHeight).toBe("94px");

    resizeRootTo(60);
    expect(messageRoot()?.style.minHeight).toBe("94px");
  });

  it("releases the floor on a user toggle and re-arms at the settled height", async () => {
    vi.useFakeTimers();
    render(AssistantMessage, messageProps({ parts: liveParts() }));
    resizeRootTo(94);

    await fireEvent.click(reasoningTrigger());

    expect(reasoningTrigger().getAttribute("aria-expanded")).toBe("true");
    expect(messageRoot()?.style.minHeight).toBe("");

    resizeRootTo(180);
    expect(messageRoot()?.style.minHeight).toBe("");

    await vi.advanceTimersByTimeAsync(HEIGHT_PIN_REARM_MS + 20);
    expect(messageRoot()?.style.minHeight).toBe("180px");

    await fireEvent.click(reasoningTrigger());

    expect(reasoningTrigger().getAttribute("aria-expanded")).toBe("false");
    expect(messageRoot()?.style.minHeight).toBe("");

    resizeRootTo(120);
    expect(messageRoot()?.style.minHeight).toBe("");

    rootHeight.current = 94;
    await vi.advanceTimersByTimeAsync(HEIGHT_PIN_REARM_MS + 20);
    expect(messageRoot()?.style.minHeight).toBe("94px");
  });

  it("clears the floor and disconnects when the first visible text arrives", async () => {
    const view = render(AssistantMessage, messageProps({ parts: liveParts() }));
    resizeRootTo(94);

    expect(messageRoot()?.style.minHeight).toBe("94px");

    await view.rerender(messageProps({ parts: [textPart("Visible answer")] }));

    expect(messageRoot()?.style.minHeight).toBe("");
    expect(TestResizeObserver.instances[0]?.disconnect).toHaveBeenCalledOnce();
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
