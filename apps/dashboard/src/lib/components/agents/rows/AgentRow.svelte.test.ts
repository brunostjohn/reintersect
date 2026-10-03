import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationCore } from "$lib/components/agents/conversation";
import type { AgentEventRow } from "$lib/components/agents/model";
import { TRANSCRIPT_FOOTER_ANCHOR } from "@reintersect/database/agentTranscript";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationTurns, TurnHover } from "$lib/components/agents/turns";
import AgentRowHarness from "./AgentRowHarness.test.svelte";

const { segmentRowFixture } = vi.hoisted(() => ({
  segmentRowFixture: async () => ({
    default: (await import("$lib/components/agents/conversation/SegmentRowFixture.test.svelte"))
      .default,
  }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  AUTH_CTX_KEY: "authContext",
  useAuthContext: () => ({ memberId: "member-1" }),
}));

vi.mock("$lib/components/zero", () => ({
  ROW_INTERACTIVE_EXIT_OVERSCAN: "0px",
  useRowUpgrades: () => undefined,
  useRowVisibility: () => undefined,
  useZero: () => ({ mutate: vi.fn() }),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      addMessageReaction: (args: unknown) => ({ mutator: "ai.addMessageReaction", args }),
      removeMessageReaction: (args: unknown) => ({ mutator: "ai.removeMessageReaction", args }),
    },
  },
}));

vi.mock("$lib/hooks/useWorkingLine.svelte", () => ({
  useWorkingLine: () => ({ lineFor: () => undefined }),
}));

vi.mock("$lib/components/agents/messages", async () => ({
  UserMessage: (await import("$lib/components/agents/messages/UserMessage.svelte")).default,
  formatDuration: (await import("$lib/components/agents/messages/chainSummary")).formatDuration,
}));

vi.mock("$lib/components/agents/rows/ChainSegmentRow.svelte", segmentRowFixture);
vi.mock("$lib/components/agents/rows/TextSegmentRow.svelte", segmentRowFixture);
vi.mock("$lib/components/agents/rows/DataSegmentRow.svelte", segmentRowFixture);
vi.mock("$lib/components/agents/rows/TurnFooterRow.svelte", segmentRowFixture);

const PROMPT = "Summarise the launch notes";

const FAILED_ID = "user2";

const failedPrompt: AgentUIMessage = {
  id: FAILED_ID,
  role: "user",
  parts: [
    {
      type: "data-userContent",
      data: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: PROMPT }] }],
      },
    },
  ],
};

const userEvent = (id: string, sortPath: string): AgentEventRow => ({
  id: `${id}event`,
  sortPath,
  parentId: null,
  userMessage: { id, content: { type: "doc" }, createdAt: 1 },
});

const ROOTS = [userEvent("user1", "01JAAAAAAAAAAAAAAAAAAAAAAA")];

const cleanups: (() => void)[] = [];

afterEach(() => {
  cleanup();

  for (const dispose of cleanups.splice(0)) dispose();
});

const inRoot = <T>(create: () => T) => {
  const holder: { value?: T } = {};

  cleanups.push(
    $effect.root(() => {
      holder.value = create();
    }),
  );

  if (holder.value === undefined) throw new Error("Nothing mounted in the effect root");

  return holder.value;
};

const mountTurns = () => {
  const roots = $state<{ events: readonly AgentEventRow[] }>({ events: ROOTS });
  const turns = inRoot(
    () =>
      new ConversationTurns({
        conversationId: () => "conversation1",
        rootEvents: () => roots.events,
        live: () => undefined,
        chatStatus: () => "error",
        turnSettled: () => true,
        isCompactionPending: () => false,
        pendingMessages: () => [failedPrompt],
      }),
  );

  cleanups.push(() => turns.dispose());

  return {
    turns,
    land: () => {
      roots.events = [...ROOTS, userEvent(FAILED_ID, "01JAAAAAAAAAAAAAAAAAAAAAAB")];
      flushSync();
    },
  };
};

const coreFixture = (turns: ConversationTurns, retry: (id: string) => void) =>
  ({
    turns,
    turnPhase: "settled",
    turnSettled: true,
    latestTurnCompacted: false,
    hasMultipleParticipants: false,
    selfAuthor: undefined,
    turnRewrite: { resendEditedMessage: vi.fn() },
    composerSend: {
      pendingMessage: (id: string) => (id === FAILED_ID ? { status: "failed" } : undefined),
      retry,
    },
    conversationId: "conversation1",
    reactionsEnabled: false,
    capabilities: AGENT_CAPABILITIES.reintersect,
  }) as unknown as ConversationCore;

const footerEvent = (messageId: string, parentSortPath: string): AgentEventRow => ({
  id: `${messageId}footer`,
  sortPath: `${parentSortPath}7ZZZZZZZZZZZZZZZZZZZZZZZZZ`,
  parentId: `${messageId}event`,
  assistantSegmentId: `${messageId}footer`,
  assistantSegment: {
    id: `${messageId}footer`,
    conversationId: "conversation1",
    assistantMessageId: messageId,
    anchor: TRANSCRIPT_FOOTER_ANCHOR,
    kind: "footer",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    part: null,
    summary: null,
  },
});

const assistantEvent = (id: string, sortPath: string): AgentEventRow => ({
  id: `${id}event`,
  sortPath,
  parentId: null,
  assistantMessage: { id, message: {}, createdAt: 1 },
});

const compactionEvent = (sortPath: string): AgentEventRow => ({
  id: `compaction${sortPath}`,
  sortPath,
  parentId: null,
  systemEvent: {
    id: `system${sortPath}`,
    kind: "compaction",
    actorId: null,
    createdAt: 1,
    updatedAt: 1,
    data: { status: "done", summary: "Summary", durationMs: 5400 },
  },
});

describe("AgentRow for the halves of a split reply", () => {
  it("marks only the footer of the half before the compaction as continuing", () => {
    const roots = [
      userEvent("user1", "01JAAAAAAAAAAAAAAAAAAAAAAA"),
      assistantEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
      compactionEvent("01JAAAAAAAAAAAAAAAAAAAAAAC"),
      assistantEvent("assistant2", "01JAAAAAAAAAAAAAAAAAAAAAAD"),
    ];
    const turns = inRoot(
      () =>
        new ConversationTurns({
          conversationId: () => "conversation1",
          rootEvents: () => roots,
          live: () => undefined,
          chatStatus: () => "ready",
          turnSettled: () => true,
          isCompactionPending: () => false,
          pendingMessages: () => [],
        }),
    );

    cleanups.push(() => turns.dispose());
    render(AgentRowHarness, {
      core: coreFixture(turns, vi.fn()),
      rows: [
        footerEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
        footerEvent("assistant2", "01JAAAAAAAAAAAAAAAAAAAAAAD"),
      ],
    });

    expect(screen.getByTestId("assistant1footer").dataset.continuesBelow).toBe("true");
    expect(screen.getByTestId("assistant2footer").dataset.continuesBelow).toBe("false");
  });
});

describe("AgentRow beyond the root message window", () => {
  it("continues a split half that only the loaded rows know about", () => {
    const turns = inRoot(
      () =>
        new ConversationTurns({
          conversationId: () => "conversation1",
          rootEvents: () => [userEvent("user9", "01JZZZZZZZZZZZZZZZZZZZZZZZ")],
          live: () => undefined,
          chatStatus: () => "ready",
          turnSettled: () => true,
          isCompactionPending: () => false,
          pendingMessages: () => [],
        }),
    );

    cleanups.push(() => turns.dispose());
    render(AgentRowHarness, {
      core: coreFixture(turns, vi.fn()),
      rows: [
        footerEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
        footerEvent("assistant2", "01JAAAAAAAAAAAAAAAAAAAAAAD"),
      ],
      footerLayouts: new Map([["assistant1", "continuing" as const]]),
    });

    expect(screen.getByTestId("assistant1footer").dataset.continuesBelow).toBe("true");
    expect(screen.getByTestId("assistant2footer").dataset.continuesBelow).toBe("false");
  });
});

const textEvent = (messageId: string, parentSortPath: string): AgentEventRow => ({
  ...footerEvent(messageId, parentSortPath),
  id: `${messageId}text`,
  sortPath: `${parentSortPath}01JAAAAAAAAAAAAAAAAAAAAAAA`,
  assistantSegmentId: `${messageId}text`,
  assistantSegment: {
    id: `${messageId}text`,
    conversationId: "conversation1",
    assistantMessageId: messageId,
    anchor: 1,
    kind: "text",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    part: { type: "text", text: "Answer." },
    summary: null,
  },
});

describe("AgentRow hover across a turn", () => {
  const FRAME_MS = 16;

  const renderTurns = () => {
    const turns = inRoot(
      () =>
        new ConversationTurns({
          conversationId: () => "conversation1",
          rootEvents: () => [
            assistantEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
            assistantEvent("assistant2", "01JAAAAAAAAAAAAAAAAAAAAAAD"),
          ],
          live: () => undefined,
          chatStatus: () => "ready",
          turnSettled: () => true,
          isCompactionPending: () => false,
          pendingMessages: () => [],
        }),
    );
    const hover = new TurnHover();

    cleanups.push(() => turns.dispose());
    cleanups.push(() => hover.dispose());
    render(AgentRowHarness, {
      core: coreFixture(turns, vi.fn()),
      hover,
      rows: [
        assistantEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
        textEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
        footerEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
        textEvent("assistant2", "01JAAAAAAAAAAAAAAAAAAAAAAD"),
        footerEvent("assistant2", "01JAAAAAAAAAAAAAAAAAAAAAAD"),
      ],
    });
  };

  const turnScopeOf = (testId: string) => {
    const scope = screen.getByTestId(testId).closest("[data-agent-turn]");

    if (scope === null) throw new Error(`No turn scope around ${testId}`);

    return scope;
  };

  const revealed = (messageId: string) => screen.getByTestId(`${messageId}footer`).dataset.revealed;

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reveals a turn's footer actions from any of its rows and hides them on leaving", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    renderTurns();

    expect(revealed("assistant1")).toBe("false");

    await fireEvent.pointerEnter(turnScopeOf("assistant1text"));

    expect(revealed("assistant1")).toBe("true");
    expect(revealed("assistant2")).toBe("false");

    await fireEvent.pointerLeave(turnScopeOf("assistant1text"));
    await fireEvent.pointerEnter(turnScopeOf("assistant1footer"));
    vi.advanceTimersByTime(FRAME_MS);
    flushSync();

    expect(revealed("assistant1")).toBe("true");

    await fireEvent.pointerLeave(turnScopeOf("assistant1footer"));
    vi.advanceTimersByTime(FRAME_MS);
    flushSync();

    expect(revealed("assistant1")).toBe("false");
  });

  const focusVisibleAs = (element: Element, visible: boolean) =>
    vi
      .spyOn(element, "matches")
      .mockImplementation((selector) => visible && selector === ":focus-visible");

  it("reveals the footer actions while keyboard focus is inside the turn", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    renderTurns();
    focusVisibleAs(turnScopeOf("assistant2text"), true);

    await fireEvent.focusIn(turnScopeOf("assistant2text"));

    expect(revealed("assistant2")).toBe("true");

    await fireEvent.focusOut(turnScopeOf("assistant2text"));
    vi.advanceTimersByTime(FRAME_MS);
    flushSync();

    expect(revealed("assistant2")).toBe("false");
  });

  it("lets the footer fade after a mouse click focuses an action and the pointer leaves", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    renderTurns();
    focusVisibleAs(turnScopeOf("assistant1footer"), false);

    await fireEvent.pointerEnter(turnScopeOf("assistant1footer"));
    await fireEvent.focusIn(turnScopeOf("assistant1footer"));
    await fireEvent.pointerLeave(turnScopeOf("assistant1footer"));
    vi.advanceTimersByTime(FRAME_MS);
    flushSync();

    expect(revealed("assistant1")).toBe("false");
  });
});

describe("AgentRow for a failed send", () => {
  it("renders the prompt with a retry until Zero holds its row", async () => {
    const retry = vi.fn();
    const { turns, land } = mountTurns();
    const view = render(AgentRowHarness, {
      core: coreFixture(turns, retry),
      rows: turns.listTailRows,
    });

    expect(screen.getByText(PROMPT)).toBeTruthy();
    expect(screen.getByText(/^Couldn't send this message\./)).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(retry).toHaveBeenCalledWith(FAILED_ID);

    land();
    await view.rerender({ core: coreFixture(turns, retry), rows: turns.listTailRows });

    expect(turns.listTailRows).toHaveLength(0);
    expect(screen.queryByText(PROMPT)).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
