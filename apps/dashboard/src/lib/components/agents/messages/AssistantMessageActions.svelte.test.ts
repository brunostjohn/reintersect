import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { ConversationType } from "@reintersect/database/browser";
import type { ComponentProps } from "svelte";
import type {
  AgentEventRow,
  AssistantMessageRow,
  MessageReaction,
} from "$lib/components/agents/model";
import type { TurnView } from "$lib/components/agents/turns";
import { TRANSCRIPT_FOOTER_ANCHOR } from "@reintersect/database/agentTranscript";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AssistantMessageActions from "$lib/components/agents/messages/AssistantMessageActions.svelte";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";

const mocks = vi.hoisted(() => ({
  zero: { current: null as { run: (...args: unknown[]) => Promise<unknown> } | null },
  copyTextToClipboard: vi.fn((_text: string) => Promise.resolve()),
  fork: vi.fn(),
  forkPending: false,
  forkSuccess: false,
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({
    mutate: vi.fn(),
    get current() {
      return mocks.zero.current;
    },
  }),
  useZeroMutation: vi.fn(),
}));

vi.mock("$lib/components/agents/hooks", () => ({
  useCopyConversation: () => ({
    isPending: mocks.forkPending,
    isSuccess: mocks.forkSuccess,
    fork: mocks.fork,
  }),
}));

vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: vi.fn() }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard: mocks.copyTextToClipboard,
  useIsPhone: () => ({ current: false }),
}));

vi.mock("@reintersect/zero", () => ({
  getAgentTurnTextSegmentsQuery: (args: unknown) => ({ query: "turnTextSegments", args }),
  mutators: {
    ai: {
      addMessageReaction: (args: unknown) => ({ mutator: "ai.addMessageReaction", args }),
      removeMessageReaction: (args: unknown) => ({ mutator: "ai.removeMessageReaction", args }),
      copyConversation: (args: unknown) => ({ mutator: "ai.copyConversation", args }),
    },
  },
}));

const feedbackApi = {
  clear: vi.fn(() => Promise.resolve()),
  set: vi.fn(() => Promise.resolve()),
};

const SETTLED_SUMMARY = {
  partCount: 2,
  stepCount: 1,
  lastSegment: {
    anchor: 1,
    kind: "error",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    summary: null,
  },
  chainCount: 1,
  pendingClientTools: [],
  citations: [],
  latestActivity: null,
  inlineAttachmentIds: [],
  fileChangeFingerprints: [],
} as unknown as TranscriptSummary;

const PLACEHOLDER_SUMMARY = {
  ...SETTLED_SUMMARY,
  partCount: 1,
  lastSegment: {
    anchor: 0,
    kind: "chain",
    complete: false,
    firstStepIndex: 0,
    lastStepIndex: 0,
    summary: { chainOrdinal: 0 },
  },
} as unknown as TranscriptSummary;

const AWAITING_SUMMARY: TranscriptSummary = {
  ...SETTLED_SUMMARY,
  pendingClientTools: [{ toolCallId: "connect-1", type: "tool-createConnection", input: {} }],
};

interface RenderActionsOptions {
  summary?: TranscriptSummary;
  isLatest?: boolean;
  isLastAssistantMessage?: boolean;
  settled?: boolean;
  turnSettled?: boolean;
  latestTurnCompacted?: boolean;
  onRegenerate?: (assistantMessageId: string) => void;
  conversationId?: string;
  completedAt?: number | null;
  reactionsEnabled?: boolean;
  feedback?: { id: string; rating: "Up" | "Down"; reason: string | null };
  reactions?: MessageReaction[];
  loadedRows?: readonly AgentEventRow[];
  conversationType?: ConversationType;
}

const messageFixture = ({
  feedback,
  reactions,
  completedAt = 1,
}: RenderActionsOptions): AssistantMessageRow => ({
  id: "assistant-1",
  message: {},
  createdAt: 0,
  completedAt,
  feedback: feedback === undefined ? [] : [feedback],
  reactions,
});

const turnFixture = ({ isLatest = true, settled = true }: RenderActionsOptions): TurnView => ({
  messageId: "assistant-1",
  isLatest,
  turnActive: !settled,
  chainsActive: !settled,
  settled,
  continuesBelow: false,
  message: undefined,
  summary: undefined,
  timing: undefined,
  startedAt: undefined,
  revealPending: false,
  streaming: false,
  citations: new Map(),
  inlineAttachmentIds: new Set(),
  attachments: [],
  liveItems: () => [],
  openChainPatch: () => undefined,
  line: () => DEFAULT_WORKING_LINE,
});

const renderActions = (options: RenderActionsOptions) => {
  const {
    isLastAssistantMessage = true,
    turnSettled = true,
    latestTurnCompacted = false,
    onRegenerate = vi.fn(),
    conversationId,
    reactionsEnabled = false,
    loadedRows,
    conversationType = "reintersect",
  } = options;

  return render(AssistantMessageActions, {
    props: {
      core: {
        turns: { lastAssistantMessageId: isLastAssistantMessage ? "assistant-1" : "assistant-2" },
        turnSettled,
        latestTurnCompacted,
        feedbackApi,
        turnRewrite: { regenerate: onRegenerate },
        conversationId,
        reactionsEnabled,
        capabilities: AGENT_CAPABILITIES[conversationType],
      },
      turn: turnFixture(options),
      message: messageFixture(options),
      summary: options.summary ?? SETTLED_SUMMARY,
      controller: loadedRows === undefined ? undefined : { loadedRows },
    } as unknown as ComponentProps<typeof AssistantMessageActions>,
  });
};

beforeEach(() => {
  cleanup();
  feedbackApi.clear.mockClear();
  feedbackApi.set.mockClear();
  mocks.copyTextToClipboard.mockClear();
  mocks.fork.mockClear();
  mocks.forkPending = false;
  mocks.forkSuccess = false;
  mocks.zero.current = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("AssistantMessageActions", () => {
  it("forks from the assistant message it belongs to", async () => {
    renderActions({ conversationId: "convo-1" });

    await fireEvent.click(screen.getByRole("button", { name: "Branch into new chat" }));

    expect(mocks.fork).toHaveBeenCalledWith("assistant-1");
  });

  it.each([
    ["without a conversation ID", { conversationId: undefined }],
    [
      "for a Claude Code conversation",
      { conversationId: "convo-1", conversationType: "claudeCode" },
    ],
    ["for a Codex conversation", { conversationId: "convo-1", conversationType: "codex" }],
    ["before the turn settles", { conversationId: "convo-1", settled: false, turnSettled: false }],
    ["before the assistant message is complete", { conversationId: "convo-1", completedAt: null }],
    ["for a placeholder", { conversationId: "convo-1", summary: PLACEHOLDER_SUMMARY }],
    [
      "while a client tool waits on the user",
      { conversationId: "convo-1", summary: AWAITING_SUMMARY },
    ],
  ] as const)("withholds fork %s", (_label, options) => {
    renderActions(options);

    expect(screen.queryByRole("button", { name: "Branch into new chat" })).toBeNull();
  });

  it("disables the fork action and announces its pending state", () => {
    mocks.forkPending = true;

    renderActions({ conversationId: "convo-1" });

    const button = screen.getByRole("button", { name: "Branch into new chat" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("shows a green confirmation after the fork succeeds", () => {
    mocks.forkPending = true;
    mocks.forkSuccess = true;

    renderActions({ conversationId: "convo-1" });

    const button = screen.getByRole("button", { name: "Branch created" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.hasAttribute("aria-busy")).toBe(false);
    expect(button.querySelector("svg")?.classList.contains("text-green-600")).toBe(true);
  });

  it("regenerates the message it belongs to", async () => {
    const onRegenerate = vi.fn();

    renderActions({ onRegenerate });

    await fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));

    expect(onRegenerate).toHaveBeenCalledWith("assistant-1");
  });

  it("offers regenerate only on the last assistant message", () => {
    renderActions({ isLastAssistantMessage: false, isLatest: false });

    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy reply" })).toBeTruthy();
  });

  it.each(["claudeCode", "codex"] as const)(
    "withholds regenerate from a %s conversation",
    (type) => {
      renderActions({ conversationType: type });

      expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
      expect(screen.getByRole("button", { name: "Copy reply" })).toBeTruthy();
    },
  );

  it("withholds regenerate until the turn has settled", () => {
    renderActions({ turnSettled: false, settled: false });

    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
  });

  it("withholds regenerate once the turn sits behind a compaction checkpoint", () => {
    renderActions({ latestTurnCompacted: true });

    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy reply" })).toBeTruthy();
  });

  it("hides and disables itself while the turn is still running", () => {
    const { container } = renderActions({ turnSettled: false, settled: false });

    expect(container.firstElementChild?.hasAttribute("inert")).toBe(true);
    expect(container.firstElementChild?.className).toContain("pointer-events-none");
  });

  it("stays out of the way while a client tool waits on the user", () => {
    const { container } = renderActions({ summary: AWAITING_SUMMARY });

    expect(container.firstElementChild?.className).toContain("pointer-events-none");
    expect(container.firstElementChild?.className).toContain("group-hover:opacity-0");
    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
  });

  it("stays visible on the latest settled reply", () => {
    const { container } = renderActions({});

    expect(container.firstElementChild?.hasAttribute("inert")).toBe(false);
    expect(container.firstElementChild?.className).not.toContain("pointer-events-none");
    expect(container.firstElementChild?.className).toContain("opacity-100");
  });

  it("records a like against the message", async () => {
    renderActions({});

    await fireEvent.click(screen.getByRole("button", { name: "Like" }));

    expect(feedbackApi.set).toHaveBeenCalledWith(
      expect.objectContaining({
        assistantMessageId: "assistant-1",
        rating: "Up",
        reason: null,
      }),
    );
  });

  it("clears an existing vote when its thumb is pressed again", async () => {
    renderActions({ feedback: { id: "feedback-1", rating: "Up", reason: null } });

    const like = screen.getByRole("button", { name: "Like" });
    expect(like.getAttribute("aria-pressed")).toBe("true");

    await fireEvent.click(like);

    expect(feedbackApi.clear).toHaveBeenCalledWith("feedback-1");
    expect(feedbackApi.set).not.toHaveBeenCalled();
  });

  it("holds the dislike until the reason panel closes, and keeps the row visible meanwhile", async () => {
    const { container } = renderActions({ isLastAssistantMessage: false, isLatest: false });

    await fireEvent.click(screen.getByRole("button", { name: "Dislike" }));

    expect(await screen.findByLabelText("Feedback reason")).toBeTruthy();
    expect(feedbackApi.set).not.toHaveBeenCalled();
    expect(container.firstElementChild?.className).toContain("opacity-100");

    await fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(feedbackApi.set).toHaveBeenCalledTimes(1);
    expect(feedbackApi.set).toHaveBeenCalledWith(
      expect.objectContaining({ rating: "Down", reason: null }),
    );
  });
});

describe("AssistantMessageActions copy", () => {
  const segmentRow = (anchor: number, kind: "text" | "footer", text?: string): AgentEventRow => ({
    id: `segment${anchor}`,
    sortPath: `01JA${anchor}`,
    parentId: "headevent",
    assistantSegmentId: `segment${anchor}`,
    assistantSegment: {
      id: `segment${anchor}`,
      conversationId: "convo-1",
      assistantMessageId: "assistant-1",
      anchor,
      kind,
      complete: true,
      firstStepIndex: 0,
      lastStepIndex: 0,
      part: text === undefined ? null : { type: "text", text },
      summary: null,
    },
  });

  const LOADED_TURN: readonly AgentEventRow[] = [
    {
      id: "headevent",
      sortPath: "01JA",
      parentId: null,
      assistantMessage: { id: "assistant-1", message: {}, createdAt: 0 },
    },
    segmentRow(1, "text", "First."),
    segmentRow(2, "text", "Second."),
    segmentRow(TRANSCRIPT_FOOTER_ANCHOR, "footer"),
  ];

  const stalledZero = () => {
    const run = vi.fn((..._args: unknown[]) => new Promise<unknown>(() => undefined));
    mocks.zero.current = { run };

    return run;
  };

  const copyButton = () => screen.getByRole("button", { name: "Copy reply" });

  it("copies a loaded turn's text at once without waiting on Zero", async () => {
    const run = stalledZero();

    renderActions({ conversationId: "convo-1", loadedRows: LOADED_TURN });
    await fireEvent.click(copyButton());

    await waitFor(() =>
      expect(mocks.copyTextToClipboard).toHaveBeenCalledWith("First.\n\nSecond."),
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("stops waiting on a stalled Zero, announces the failure, and accepts the next press", async () => {
    vi.useFakeTimers();
    const run = stalledZero();

    renderActions({ conversationId: "convo-1" });
    await fireEvent.click(copyButton());
    await vi.advanceTimersByTimeAsync(100);

    expect(copyButton().getAttribute("aria-busy")).toBe("true");
    expect(run).toHaveBeenCalledWith(
      { query: "turnTextSegments", args: { conversationId: "convo-1", messageId: "assistant-1" } },
      { type: "complete" },
    );

    await vi.advanceTimersByTimeAsync(3300);

    expect(copyButton().hasAttribute("aria-busy")).toBe(false);
    expect(copyButton().querySelector("[aria-live]")?.textContent).toBe("Copy failed. Try again.");
    expect(mocks.copyTextToClipboard).not.toHaveBeenCalled();

    await fireEvent.click(copyButton());
    await vi.advanceTimersByTimeAsync(100);

    expect(run).toHaveBeenCalledTimes(3);
  });
});

describe("AssistantMessageActions add-reaction trigger", () => {
  const reactionProps = { reactionsEnabled: true, conversationId: "convo-1" };

  it("offers add-reaction when the conversation is shared and the message has no reactions", () => {
    renderActions(reactionProps);

    expect(screen.getByRole("button", { name: "Add reaction" })).toBeTruthy();
  });

  it("yields to the pill row once reactions exist", () => {
    renderActions({ ...reactionProps, reactions: [{ id: "r1", emoji: "🎉" }] });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
  });

  it("hides add-reaction when the conversation is not shared", () => {
    renderActions({ ...reactionProps, reactionsEnabled: false });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
  });

  it("wears the same square hover as the other message actions", () => {
    renderActions(reactionProps);

    const addReaction = screen.getByRole("button", { name: "Add reaction" });

    expect(addReaction.className).not.toContain("rounded-full");
    expect(addReaction.className).toBe(
      screen.getByRole("button", { name: "Copy reply" }).className,
    );
  });
});

describe("AssistantMessageActions on touch", () => {
  it("keeps the actions visible where hover does not exist", () => {
    const { container } = renderActions({});

    expect(container.firstElementChild?.className).toContain("[@media(hover:none)]:opacity-100");
  });

  it("stays suppressed on a placeholder turn where hover does not exist", () => {
    const { container } = renderActions({ summary: PLACEHOLDER_SUMMARY });

    expect(container.firstElementChild?.className).toContain("[@media(hover:none)]:opacity-0");
  });
});
