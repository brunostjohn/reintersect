import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { ConversationCore } from "$lib/components/agents/conversation";
import type { AgentSegmentEventRow, AssistantMessageRow } from "$lib/components/agents/model";
import type { TurnView } from "$lib/components/agents/turns";
import { TRANSCRIPT_FOOTER_ANCHOR } from "@reintersect/database/agentTranscript";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import TurnFooterRowHarness from "./TurnFooterRowHarness.test.svelte";

interface TextSegmentRow {
  id: string;
  anchor: number;
  part: unknown;
}

const { copyTextToClipboard, prefetch, run, textSegmentsQuery } = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn(() => Promise.resolve()),
  prefetch: { options: undefined as (() => { queries?: unknown }) | undefined },
  run: vi.fn(),
  textSegmentsQuery: vi.fn((args: unknown) => ({ query: "turnTextSegments", args })),
}));

const TEXT_SEGMENTS: TextSegmentRow[] = [
  { id: "segment1", anchor: 1, part: { type: "text", text: "  First answer.  " } },
  { id: "segment2", anchor: 4, part: { type: "text", text: "Second answer." } },
];

const COPIED_TEXT = "First answer.\n\nSecond answer.";

vi.mock("$lib/components/agents/hooks/useCopyConversation.svelte", () => ({
  useCopyConversation: () => ({ isPending: false, isSuccess: false, fork: vi.fn() }),
}));

vi.mock("$lib/components/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/zero")>()),
  useZero: () => ({ mutate: vi.fn(), current: { run } }),
}));

vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  usePrefetch: (options: () => { queries?: unknown }) => {
    prefetch.options = options;
  },
}));

vi.mock("@reintersect/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero")>()),
  getAgentTurnTextSegmentsQuery: textSegmentsQuery,
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard,
  useIsPhone: () => ({ current: false }),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const { activityTasks } = vi.hoisted(() => ({ activityTasks: { current: [] as unknown[] } }));

vi.mock("$lib/components/agents/activity/conversationActivity.svelte", () => ({
  useConversationActivity: () => ({
    get tasks() {
      return activityTasks.current;
    },
  }),
}));

const SUMMARY = {
  partCount: 3,
  stepCount: 1,
  lastSegment: {
    anchor: 2,
    kind: "text",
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

const REACTION = {
  id: "reaction1",
  emoji: "🎉",
  member: { id: "member-ada", user: { id: "user-ada", firstName: "Ada", lastName: "L" } },
};

const MESSAGE: AssistantMessageRow = {
  id: "assistant1",
  message: {},
  createdAt: 1,
  reactions: [REACTION],
  transcriptSummary: SUMMARY,
};

const footerRow = (assistantMessage?: AssistantMessageRow): AgentSegmentEventRow => ({
  id: "footer1",
  sortPath: "01JAAAAAAAAAAAAAAAAAAAAAAA01JZZZZZZZZZZZZZZZZZZZZZZZ",
  parentId: "turn1",
  assistantSegmentId: "footer1",
  assistantSegment: {
    id: "footer1",
    conversationId: "conversation1",
    assistantMessageId: "assistant1",
    anchor: TRANSCRIPT_FOOTER_ANCHOR,
    kind: "footer",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    part: null,
    summary: null,
    assistantMessage,
  },
});

const turnFixture = (fields: Partial<TurnView> = {}): TurnView => ({
  messageId: "assistant1",
  isLatest: true,
  turnActive: false,
  chainsActive: false,
  settled: true,
  continuesBelow: false,
  message: MESSAGE,
  summary: SUMMARY,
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
  ...fields,
});

const coreFixture = (turnSettled: boolean) =>
  ({
    conversationId: "conversation1",
    reactionsEnabled: true,
    feedbackApi: { clear: vi.fn(() => Promise.resolve()), set: vi.fn(() => Promise.resolve()) },
    turnRewrite: { regenerate: vi.fn() },
    turns: { lastAssistantMessageId: "assistant1" },
    turnSettled,
    latestTurnCompacted: false,
    capabilities: AGENT_CAPABILITIES.reintersect,
  }) as unknown as ConversationCore;

interface RenderFooterOptions {
  turn?: TurnView;
  row?: AgentSegmentEventRow;
  compact?: boolean;
  continuesBelow?: boolean;
  revealed?: boolean;
}

const renderFooter = ({
  turn = turnFixture(),
  row = footerRow(),
  compact = false,
  continuesBelow = false,
  revealed = false,
}: RenderFooterOptions = {}) =>
  render(TurnFooterRowHarness, {
    props: { core: coreFixture(turn.settled), turn, row, compact, continuesBelow, revealed },
    context: new Map([
      [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-me" }],
    ]),
  });

class ClipboardItemStub {
  static items: Record<string, Promise<unknown>>[] = [];

  constructor(record: Record<string, Promise<unknown>>) {
    ClipboardItemStub.items.push(record);
  }
}

class BlobStub {
  readonly parts: readonly string[];

  constructor(parts: readonly string[]) {
    this.parts = parts;
  }
}

afterEach(() => {
  cleanup();
  copyTextToClipboard.mockClear();
  textSegmentsQuery.mockClear();
  run.mockReset();
  ClipboardItemStub.items = [];
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
});

describe("TurnFooterRow while the turn is active", () => {
  it("keeps the actions hidden, inert and out of reach and leaves reactions out", () => {
    const { container } = renderFooter({
      turn: turnFixture({ turnActive: true, settled: false }),
    });
    const actions = container.firstElementChild?.lastElementChild;

    expect(actions?.hasAttribute("inert")).toBe(true);
    expect(actions?.className).toContain("pointer-events-none");
    expect(actions?.className).toContain("group-hover:opacity-0");
    expect(screen.queryByText("🎉")).toBeNull();
    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
  });
});

describe("TurnFooterRow once the turn settles", () => {
  it("shows the reactions and the actions", () => {
    const { container } = renderFooter();
    const actions = container.firstElementChild?.lastElementChild;

    expect(actions?.hasAttribute("inert")).toBe(false);
    expect(actions?.className).not.toContain("pointer-events-none");
    expect(screen.getByText("🎉")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeTruthy();
  });

  it("prefetches the turn's text on intent and copies it once it syncs", async () => {
    run.mockResolvedValue(TEXT_SEGMENTS);

    const { container } = renderFooter();
    const actions = container.firstElementChild?.lastElementChild;

    if (actions === null || actions === undefined) throw new Error("Missing actions");

    expect(prefetch.options?.().queries).toBeUndefined();

    await fireEvent.focusIn(actions);

    expect(prefetch.options?.().queries).toEqual({
      query: "turnTextSegments",
      args: { conversationId: "conversation1", messageId: "assistant1" },
    });

    await fireEvent.click(screen.getByRole("button", { name: "Copy reply" }));

    await waitFor(() => expect(copyTextToClipboard).toHaveBeenCalledWith(COPIED_TEXT));
    expect(run).toHaveBeenCalledWith(
      {
        query: "turnTextSegments",
        args: { conversationId: "conversation1", messageId: "assistant1" },
      },
      { type: "complete" },
    );
  });

  it("writes the clipboard inside the tap and fills it once the text arrives", async () => {
    const synced: { resolve?: (rows: TextSegmentRow[]) => void } = {};
    const write = vi.fn(() => Promise.resolve());

    run.mockReturnValue(
      new Promise<TextSegmentRow[]>((resolve) => {
        synced.resolve = resolve;
      }),
    );
    vi.stubGlobal("ClipboardItem", ClipboardItemStub);
    vi.stubGlobal("Blob", BlobStub);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { write } });
    renderFooter();

    await fireEvent.click(screen.getByRole("button", { name: "Copy reply" }));

    expect(write).toHaveBeenCalledTimes(1);
    expect(copyTextToClipboard).not.toHaveBeenCalled();

    synced.resolve?.(TEXT_SEGMENTS);

    await expect(ClipboardItemStub.items[0]?.["text/plain"]).resolves.toMatchObject({
      parts: [COPIED_TEXT],
    });
  });

  it("stays out of the way while a client tool waits on the user", () => {
    const { container } = renderFooter({
      turn: turnFixture({
        summary: {
          ...SUMMARY,
          pendingClientTools: [{ toolCallId: "q1", type: "tool-multiChoice", input: {} }],
        },
      }),
    });

    expect(container.firstElementChild?.lastElementChild?.hasAttribute("inert")).toBe(true);
  });

  it("stays suppressed on a placeholder turn", () => {
    const { container } = renderFooter({
      turn: turnFixture({ summary: { ...SUMMARY, partCount: 0, lastSegment: null } }),
    });

    expect(container.firstElementChild?.lastElementChild?.className).toContain(
      "[@media(hover:none)]:opacity-0",
    );
  });
});

describe("TurnFooterRow beyond the root message window", () => {
  it("falls back to the footer row's own assistant message", () => {
    const { container } = renderFooter({
      turn: turnFixture({ message: undefined, summary: undefined }),
      row: footerRow(MESSAGE),
    });
    const actions = container.firstElementChild?.lastElementChild;

    expect(screen.getByText("🎉")).toBeTruthy();
    expect(actions?.hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("button", { name: "Copy reply" })).toBeTruthy();
  });

  it("stays empty while neither source holds the message", () => {
    const { container } = renderFooter({
      turn: turnFixture({ message: undefined, summary: undefined }),
    });

    expect(screen.queryByText("🎉")).toBeNull();
    expect(container.firstElementChild?.lastElementChild?.hasAttribute("inert")).toBe(true);
  });
});

describe("TurnFooterRow hover reveal", () => {
  it("shows an earlier turn's actions only while that turn is hovered", () => {
    const earlier = turnFixture({ isLatest: false });
    const resting = renderFooter({ turn: earlier });

    expect(
      resting.container.firstElementChild?.lastElementChild?.classList.contains("opacity-100"),
    ).toBe(false);

    cleanup();

    const hovered = renderFooter({ turn: earlier, revealed: true });
    const actions = hovered.container.firstElementChild?.lastElementChild;

    expect(actions?.classList.contains("opacity-100")).toBe(true);
    expect(actions?.hasAttribute("inert")).toBe(false);
  });

  it("keeps a running turn's actions hidden and inert while hovered", () => {
    const { container } = renderFooter({
      turn: turnFixture({ turnActive: true, settled: false }),
      revealed: true,
    });
    const actions = container.firstElementChild?.lastElementChild;

    expect(actions?.classList.contains("opacity-100")).toBe(false);
    expect(actions?.hasAttribute("inert")).toBe(true);
  });
});

describe("TurnFooterRow attachments", () => {
  const REPORT = {
    id: "attachment1",
    position: 0,
    fileUpload: {
      id: "file1",
      fileName: "report.pdf",
      mimeType: "application/pdf",
      fileSize: 2048,
    },
  };

  it("lists an attachment the reply does not show inline", () => {
    renderFooter({ turn: turnFixture({ message: { ...MESSAGE, attachments: [REPORT] } }) });

    expect(screen.getByRole("button", { name: "Download report.pdf" })).toBeTruthy();
  });

  it("leaves out an attachment the live reply already shows inline", () => {
    renderFooter({
      turn: turnFixture({
        message: { ...MESSAGE, attachments: [REPORT] },
        inlineAttachmentIds: new Set(["file1"]),
      }),
    });

    expect(screen.queryByRole("button", { name: "Download report.pdf" })).toBeNull();
  });
});

describe("TurnFooterRow spacing", () => {
  it("closes a turn with the full gap", () => {
    const { container } = renderFooter();

    expect(container.firstElementChild?.classList.contains("pb-12")).toBe(true);
  });

  it("tightens before a visible compaction marker", () => {
    const { container } = renderFooter({ compact: true });

    expect(container.firstElementChild?.classList.contains("pb-2")).toBe(true);
  });

  it("drops actions and reactions from a half that continues below", () => {
    const { container } = renderFooter({ continuesBelow: true });

    expect(container.firstElementChild?.classList.contains("pb-2")).toBe(true);
    expect(screen.queryByRole("button", { name: "Copy reply" })).toBeNull();
    expect(screen.queryByText("🎉")).toBeNull();
  });
});

describe("TurnFooterRow while the turn waits on background work", () => {
  const WAITING = "Waiting for PR 1948 checks";

  const monitor = conversationTask({
    id: "watch",
    toolCallId: "watch-pr",
    kind: "Monitor",
    description: "PR 1948 checks",
    assistantMessageId: "an-earlier-reply",
    startedAt: 1,
  });

  interface WaitingFooterOptions {
    readonly turn?: TurnView;
    readonly canWrite?: boolean;
    readonly tailRows?: ReadonlyArray<unknown>;
  }

  const renderWaiting = ({
    turn = turnFixture({ turnActive: true, settled: false }),
    canWrite = true,
    tailRows = [],
  }: WaitingFooterOptions = {}) => {
    const stop = vi.fn(() => Promise.resolve());
    const core = {
      ...coreFixture(turn.settled),
      turnPhase: turn.settled ? "settled" : "working",
      canWrite,
      generation: { stop },
      turns: { lastAssistantMessageId: "assistant1", tailRows },
    } as unknown as ConversationCore;
    const view = render(TurnFooterRowHarness, {
      props: { core, turn, row: footerRow() },
      context: new Map([
        [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-me" }],
      ]),
    });

    return { ...view, stop };
  };

  afterEach(() => {
    activityTasks.current = [];
    vi.useRealTimers();
  });

  it("shows the existing waiting UI while a tracked foreground command remains open", async () => {
    vi.useFakeTimers();
    activityTasks.current = [monitor];

    renderWaiting({
      turn: turnFixture({
        turnActive: true,
        settled: false,
        liveItems: () => [
          {
            key: "watch-pr",
            partIndex: 3,
            stepIndex: 1,
            hidden: false,
            part: {
              type: "tool-bash",
              toolCallId: "watch-pr",
              state: "input-available",
              input: { command: "gh pr checks 1948 --watch" },
            },
          },
        ],
      } as unknown as Partial<TurnView>),
      tailRows: [
        {
          assistantSegment: {
            assistantMessageId: "assistant1",
            kind: "chain",
            anchor: 3,
            part: null,
          },
        },
      ],
    });
    await vi.advanceTimersByTimeAsync(3000);

    expect(screen.getByText(WAITING)).toBeTruthy();
  });

  it("names what it waits for after a short settle and stops the turn", async () => {
    vi.useFakeTimers();
    activityTasks.current = [monitor];

    const { container, stop } = renderWaiting();

    expect(screen.queryByText(WAITING)).toBeNull();

    await vi.advanceTimersByTimeAsync(3000);

    expect(screen.getByText(WAITING)).toBeTruthy();
    expect(container.firstElementChild?.lastElementChild?.hasAttribute("inert")).toBe(true);

    await fireEvent.click(screen.getByRole("button", { name: "Stop" }));

    expect(stop).toHaveBeenCalledOnce();
  });

  it("mounts its live region empty and fills it so the first message is read out", async () => {
    vi.useFakeTimers();
    activityTasks.current = [monitor];

    const { container } = renderWaiting();
    const liveRegion = () => container.querySelector("[data-turn-waiting] [role='status']");

    await vi.advanceTimersByTimeAsync(3000);

    expect(liveRegion()?.textContent).toBe("");

    await vi.advanceTimersByTimeAsync(100);

    expect(liveRegion()?.textContent).toBe(WAITING);
  });

  it("holds back through the pause after a tool result while the model answers", async () => {
    vi.useFakeTimers();
    activityTasks.current = [monitor];

    const settledTool = { type: "tool-bash", state: "output-available", output: {} };

    renderWaiting({
      turn: turnFixture({
        turnActive: true,
        settled: false,
        liveItems: (anchor: number) =>
          anchor === 3
            ? [{ key: "item-3", partIndex: 3, stepIndex: 1, hidden: false, part: settledTool }]
            : [],
      } as unknown as Partial<TurnView>),
      tailRows: [
        {
          assistantSegment: {
            assistantMessageId: "assistant1",
            kind: "chain",
            anchor: 3,
            part: null,
          },
        },
      ],
    });
    await vi.advanceTimersByTimeAsync(3000);

    expect(screen.queryByText(WAITING)).toBeNull();

    await vi.advanceTimersByTimeAsync(12_000);

    expect(screen.getByText(WAITING)).toBeTruthy();
  });

  it("hides Stop from someone who can only read", async () => {
    vi.useFakeTimers();
    activityTasks.current = [monitor];

    renderWaiting({ canWrite: false });
    await vi.advanceTimersByTimeAsync(3000);

    expect(screen.getByText(WAITING)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("stays quiet while the reply still streams", async () => {
    vi.useFakeTimers();
    activityTasks.current = [monitor];

    renderWaiting({
      tailRows: [
        {
          assistantSegment: {
            assistantMessageId: "assistant1",
            kind: "text",
            anchor: 3,
            part: { type: "text", text: "CI is", state: "streaming" },
          },
        },
      ],
    });
    await vi.advanceTimersByTimeAsync(3000);

    expect(screen.queryByText(WAITING)).toBeNull();
  });

  it("stays quiet once the turn has settled", async () => {
    vi.useFakeTimers();
    activityTasks.current = [monitor];

    renderWaiting({ turn: turnFixture() });
    await vi.advanceTimersByTimeAsync(3000);

    expect(screen.queryByText(WAITING)).toBeNull();
  });
});
