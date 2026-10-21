import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  TranscriptChainSummary,
  TranscriptItemPreview,
  TranscriptPart,
} from "@reintersect/database/agentTranscript";
import type { ConversationCore } from "$lib/components/agents/conversation";
import type {
  LiveChainPatch,
  LiveItem,
  LivePart,
  LiveSegmentRow,
} from "$lib/components/agents/live";
import type { AgentSegmentEventRow } from "$lib/components/agents/model";
import type { TurnView } from "$lib/components/agents/turns";
import { HARNESS_CLAUDE_TURN_PARTS } from "@reintersect/database/agentFixtures";
import {
  foldAssistantTranscript,
  PREVIEW_COMMAND_MAX_LENGTH,
  projectItemPreview,
  transcriptItemId,
} from "@reintersect/database/agentTranscript";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveTurns } from "$lib/components/agents/live";
import { retainedPart } from "$lib/components/agents/parts/itemDetail";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import Harness from "./ChainSegmentRowHarness.test.svelte";

const grouping = vi.hoisted(() => ({ calls: 0 }));

vi.mock("$lib/components/agents/parts/chainGroups", async (importOriginal) => {
  const actual = await importOriginal<typeof import("$lib/components/agents/parts/chainGroups")>();

  return {
    ...actual,
    groupCodingChainParts: (...args: Parameters<typeof actual.groupCodingChainParts>) => {
      grouping.calls += 1;

      return actual.groupCodingChainParts(...args);
    },
  };
});

const SESSION = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };
const MESSAGE_ID = "assistant1";
const SEGMENT_ID = "segment1";
const ANCHOR = 3;
const COMPLETE = { type: "complete" };
const UNKNOWN = { type: "unknown" };

type MaterializeCall = [
  query: unknown,
  refetch: () => void,
  options: unknown,
  args: unknown,
  queryName: string | undefined,
];

class FakeView {
  current = $state.raw<unknown>(undefined);
  details = $state.raw<unknown>(UNKNOWN);
  destroy = vi.fn();
  updateTTL = vi.fn();
}

const createZero = () => {
  const chainItems = new FakeView();
  const itemDetail = new FakeView();
  const idle = new FakeView();
  const restart = { pending: false };
  const materialize = vi.fn((...[, , , , queryName]: MaterializeCall) => {
    if (queryName === "ai.chainItemDetail") return itemDetail;
    if (queryName !== "ai.chainItems") return idle;

    if (restart.pending) {
      restart.pending = false;
      chainItems.details = UNKNOWN;
    }

    return chainItems;
  });
  const releases: Array<ReturnType<typeof vi.fn>> = [];
  const preload = vi.fn((_request: unknown, _options: unknown) => {
    const release = vi.fn();

    releases.push(release);

    return { cleanup: release, complete: new Promise<void>(() => undefined) };
  });
  const zero = {
    clientID: "test",
    context: SESSION,
    current: { preload },
    destroyView: vi.fn(),
    materialize,
  };

  return {
    chainItems,
    itemDetail,
    preload,
    releases,
    chainItemsQueries: () =>
      materialize.mock.calls.filter(([, , , , queryName]) => queryName === "ai.chainItems").length,
    startNextLoadUnknown: () => {
      restart.pending = true;
    },
    context: new Map<unknown, unknown>([[ZERO_CONTEXT_KEY, zero]]),
  };
};

const todoPart = (partIndex: number, title: string, settled = true) =>
  ({
    type: "tool-SetTodos",
    toolCallId: `todo${partIndex}`,
    state: settled ? "output-available" : "input-available",
    input: {
      todos: [{ id: `t${partIndex}`, title, status: settled ? "completed" : "in_progress" }],
    },
    ...(settled ? { output: {} } : {}),
  }) as unknown as LivePart;

const itemRow = (partIndex: number, title: string) => ({
  id: `${MESSAGE_ID}:${partIndex}`,
  partIndex,
  stepIndex: 0,
  type: "tool-SetTodos",
  toolCallId: `todo${partIndex}`,
  hidden: false,
  preview: todoPart(partIndex, title),
});

const liveItem = (partIndex: number, title: string, settled = false): LiveItem => {
  const part = todoPart(partIndex, title, settled);

  return {
    key: `${MESSAGE_ID}:${partIndex}`,
    partIndex,
    stepIndex: 0,
    hidden: false,
    part,
    preview: part as unknown as TranscriptItemPreview,
  };
};

type HarnessFacts = Pick<TranscriptChainSummary, "subagentCount" | "webSearchCount">;

interface SummaryOptions {
  itemCount: number;
  complete: boolean;
  durationMs?: number;
  facts?: HarnessFacts;
}

const summaryOf = ({
  itemCount,
  complete,
  durationMs,
  facts,
}: SummaryOptions): TranscriptChainSummary => ({
  complete,
  ...(durationMs === undefined ? {} : { durationMs }),
  firstStepIndex: 0,
  lastStepIndex: 0,
  chainOrdinal: 0,
  itemCount,
  toolCalls: [],
  connectedSlugs: [],
  questionCount: 0,
  ...facts,
});

interface RowOptions {
  live?: boolean;
  complete?: boolean;
  itemCount?: number;
  durationMs?: number;
  facts?: HarnessFacts;
}

const chainRow = ({
  live = false,
  complete = true,
  itemCount = 2,
  durationMs,
  facts,
}: RowOptions = {}): AgentSegmentEventRow => ({
  id: "event-chain",
  sortPath: "0001",
  parentId: "event-turn",
  assistantSegmentId: SEGMENT_ID,
  assistantSegment: {
    id: SEGMENT_ID,
    conversationId: "conversation1",
    assistantMessageId: MESSAGE_ID,
    anchor: ANCHOR,
    kind: "chain",
    complete,
    firstStepIndex: 0,
    lastStepIndex: 0,
    part: null,
    summary: summaryOf({ itemCount, complete, durationMs, facts }),
  },
  ...(live ? { live: true, key: `${MESSAGE_ID}:${ANCHOR}` } : {}),
});

interface TurnOptions {
  chainsActive?: boolean;
  turnActive?: boolean;
  revealPending?: boolean;
  liveItems?: readonly LiveItem[];
  patch?: LiveChainPatch;
}

const turnView = ({
  chainsActive = false,
  turnActive = chainsActive,
  revealPending = false,
  liveItems = [],
  patch,
}: TurnOptions = {}): TurnView => ({
  messageId: MESSAGE_ID,
  isLatest: true,
  turnActive,
  chainsActive,
  settled: !turnActive,
  continuesBelow: false,
  message: undefined,
  summary: undefined,
  timing: undefined,
  startedAt: undefined,
  revealPending,
  streaming: chainsActive,
  citations: new Map(),
  attachments: [],
  inlineAttachmentIds: new Set(),
  liveItems: (anchor) => (anchor === ANCHOR ? liveItems : []),
  openChainPatch: (anchor) => (anchor === ANCHOR ? patch : undefined),
  line: () => DEFAULT_WORKING_LINE,
});

const ERRORED = { type: "error", error: { type: "app", message: "The sync connection dropped" } };

const coreWith = (tailRows: readonly LiveSegmentRow[] = []) =>
  ({ conversationId: "conversation1", turns: { tailRows } }) as unknown as ConversationCore;

const core = coreWith();

const textTailRow: LiveSegmentRow = {
  id: "event-text",
  parentId: "event-turn",
  sortPath: "0002",
  assistantSegmentId: "segment-text",
  assistantSegment: {
    id: "segment-text",
    conversationId: "conversation1",
    assistantMessageId: MESSAGE_ID,
    anchor: 1,
    kind: "text",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    part: { type: "text", text: "Straight to the answer.", state: "streaming" },
    summary: null,
  },
  key: `${MESSAGE_ID}:1`,
  live: true,
};

const trigger = () => document.querySelector<HTMLButtonElement>("button[aria-expanded]");
const expanded = () => trigger()?.getAttribute("aria-expanded");
const steps = () => [...document.querySelectorAll("[data-part-activity]")];
const shimmering = () => [...document.querySelectorAll(".shimmer")].map((node) => node.textContent);
const rowRoot = (container: HTMLElement) => container.firstElementChild as HTMLElement;
const pendingChain = () => chainRow({ live: true, complete: false, itemCount: 0 });

afterEach(() => cleanup());

describe("ChainSegmentRow disclosure", () => {
  it("stays collapsed by default while the chain is live and after it completes", async () => {
    const zero = createZero();
    const props = {
      conversationId: "chain-auto-close",
      core,
      turn: turnView({
        chainsActive: true,
        liveItems: [liveItem(0, "Reading"), liveItem(1, "Editing")],
      }),
      row: chainRow({ live: true, complete: false }),
    };
    const view = render(Harness, { props, context: zero.context });

    expect(expanded()).toBe("false");

    await view.rerender({ ...props, row: chainRow({ live: true, complete: true }) });

    expect(expanded()).toBe("false");
  });

  it("closes on completion after the reader opens it mid-run", async () => {
    const zero = createZero();
    const live = [liveItem(0, "Reading"), liveItem(1, "Editing")];
    const props = {
      conversationId: "chain-reopened-live",
      core,
      turn: turnView({ chainsActive: true, liveItems: live }),
      row: chainRow({ live: true, complete: false }),
    };
    const view = render(Harness, { props, context: zero.context });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");

    await view.rerender({ ...props, row: chainRow({ live: true, complete: true }) });

    expect(expanded()).toBe("false");

    await view.rerender({
      ...props,
      row: chainRow({ live: true, complete: true }),
      visible: false,
    });
    await view.rerender({ ...props, row: chainRow({ live: true, complete: true }), visible: true });

    expect(expanded()).toBe("false");
  });

  it("keeps a chain opened after completion open across a remount", async () => {
    const zero = createZero();
    const props = { conversationId: "chain-remount", core, turn: turnView(), row: chainRow() };

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;

    const view = render(Harness, { props, context: zero.context });

    expect(expanded()).toBe("false");

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");

    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(expanded()).toBe("true");
  });

  it("keeps an explicit open of a live chain across a remount", async () => {
    const zero = createZero();
    const props = {
      conversationId: "chain-live-close",
      core,
      turn: turnView({ chainsActive: true, liveItems: [liveItem(0, "Reading")] }),
      row: chainRow({ live: true, complete: false, itemCount: 1 }),
    };
    const view = render(Harness, { props, context: zero.context });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");

    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(expanded()).toBe("true");
  });
});

describe("ChainSegmentRow items", () => {
  it("does not query the chain's items while it is closed", async () => {
    const zero = createZero();

    render(Harness, {
      props: { conversationId: "chain-closed-query", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    expect(zero.chainItemsQueries()).toBe(0);

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(zero.chainItemsQueries()).toBeGreaterThan(0);
  });

  it("waits for the items before it opens", async () => {
    const zero = createZero();

    render(Harness, {
      props: { conversationId: "chain-ready", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("false");
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByText("Loading these steps…")).not.toBeNull();
    expect(steps()).toHaveLength(0);

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;
    flushSync();

    expect(expanded()).toBe("true");
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
    expect(steps()).toHaveLength(2);
  });

  it("keeps opening when the header is clicked again while the steps load", async () => {
    const zero = createZero();

    render(Harness, {
      props: { conversationId: "chain-loading-click", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);
    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;
    flushSync();

    expect(expanded()).toBe("true");
    expect(steps()).toHaveLength(2);
  });

  it("merges live items after the persisted ones, the live copy winning", async () => {
    const zero = createZero();

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Stale")];
    zero.chainItems.details = COMPLETE;

    render(Harness, {
      props: {
        conversationId: "chain-merge",
        core,
        turn: turnView({
          chainsActive: true,
          liveItems: [liveItem(1, "Editing the page"), liveItem(2, "Running the tests")],
        }),
        row: chainRow({ complete: false }),
      },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    const labels = steps().map((step) => step.textContent ?? "");

    expect(labels).toHaveLength(3);
    expect(labels[0]).not.toContain("Editing");
    expect(labels[1]).toContain("Editing the page");
    expect(labels[2]).toContain("Running the tests");
  });

  it("keeps the same item elements when live items hand over to Zero", async () => {
    const zero = createZero();
    const live = [liveItem(0, "Read", true), liveItem(1, "Editing")];
    const props = {
      conversationId: "chain-handover",
      core,
      turn: turnView({ chainsActive: true, liveItems: live }),
      row: chainRow({ live: true, complete: false }),
    };
    const view = render(Harness, { props, context: zero.context });

    await fireEvent.click(trigger() as HTMLButtonElement);

    const before = steps();

    expect(before).toHaveLength(2);

    await view.rerender({
      ...props,
      turn: turnView({ chainsActive: true }),
      row: chainRow({ complete: false }),
    });

    expect(steps()).toHaveLength(2);
    expect(steps().every((step, index) => step === before[index])).toBe(true);
    expect(retainedPart(`${MESSAGE_ID}:0`)).toBe(live[0]?.part);
    expect(retainedPart(`${MESSAGE_ID}:1`)).not.toBe(live[1]?.part);

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;
    flushSync();

    expect(steps()).toHaveLength(2);
    expect(steps().every((step, index) => step === before[index])).toBe(true);
  });
});

describe("ChainSegmentRow working row", () => {
  it("shows a shimmering Working… row with no chevron before anything streams in", () => {
    render(Harness, {
      props: {
        conversationId: "chain-working",
        core,
        turn: turnView({ chainsActive: true }),
        row: pendingChain(),
      },
      context: createZero().context,
    });

    expect(trigger()).toBeNull();
    expect(shimmering()).toEqual(["Working…"]);
  });

  it("hands the shimmer to the newest step after the reader opens the live chain", async () => {
    const props = {
      conversationId: "chain-working-handoff",
      core,
      turn: turnView({ chainsActive: true }),
      row: pendingChain(),
    };
    const view = render(Harness, { props, context: createZero().context });

    await view.rerender({
      ...props,
      turn: turnView({
        chainsActive: true,
        liveItems: [liveItem(0, "Reading the row model"), liveItem(1, "Editing the page")],
      }),
      row: chainRow({ live: true, complete: false }),
    });

    expect(expanded()).toBe("false");
    expect(shimmering()).toEqual(["Working…"]);

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");
    expect(shimmering()).toHaveLength(1);
    expect(shimmering()[0]).toContain("Editing the page");
  });

  it("takes the shimmer back when the chain is collapsed mid-stream", async () => {
    render(Harness, {
      props: {
        conversationId: "chain-working-collapse",
        core,
        turn: turnView({ chainsActive: true, liveItems: [liveItem(0, "Editing the page")] }),
        row: chainRow({ live: true, complete: false, itemCount: 1 }),
      },
      context: createZero().context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);
    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("false");
    expect(shimmering()).toEqual(["Working…"]);
  });

  it("reports a duration above a plain answer that needed no chain", () => {
    render(Harness, {
      props: {
        conversationId: "chain-no-steps",
        core,
        turn: turnView(),
        row: chainRow({ itemCount: 0, durationMs: 2000 }),
      },
      context: createZero().context,
    });

    expect(document.body.textContent).toContain("Worked for 2s.");
    expect(trigger()).toBeNull();
  });

  it("draws only a thin row for a placeholder whose generation never produced anything", () => {
    const view = render(Harness, {
      props: {
        conversationId: "chain-dormant",
        core,
        turn: turnView(),
        row: chainRow({ complete: false, itemCount: 0 }),
      },
      context: createZero().context,
    });

    expect(document.body.textContent).not.toMatch(/Worked|Working/);
    expect(rowRoot(view.container).classList.contains("h-2")).toBe(true);
    expect(shimmering()).toEqual([]);
  });
});

describe("ChainSegmentRow shimmer liveness", () => {
  it("renders a stuck step without shimmer once the turn settles", async () => {
    const zero = createZero();

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;

    render(Harness, {
      props: {
        conversationId: "chain-stuck",
        core,
        turn: turnView(),
        row: chainRow({ complete: false }),
      },
      context: zero.context,
    });

    expect(expanded()).toBe("false");

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");
    expect(steps()).toHaveLength(2);
    expect(shimmering()).toEqual([]);
  });
});

describe("ChainSegmentRow pending compaction", () => {
  const compacting = (liveItems: readonly LiveItem[] = []) =>
    turnView({ turnActive: true, chainsActive: false, liveItems });

  it("stays silent while the compaction row is the only signal", () => {
    const view = render(Harness, {
      props: { conversationId: "chain-compacting", core, turn: compacting(), row: pendingChain() },
      context: createZero().context,
    });

    expect(document.body.textContent).not.toContain("Working…");
    expect(rowRoot(view.container).classList.contains("h-2")).toBe(true);
    expect(shimmering()).toEqual([]);
  });

  it("brings the working row back once the compaction finishes", async () => {
    const props = {
      conversationId: "chain-compacted",
      core,
      turn: compacting(),
      row: pendingChain(),
    };
    const view = render(Harness, { props, context: createZero().context });

    await view.rerender({ ...props, turn: turnView({ chainsActive: true }) });

    expect(shimmering()).toEqual(["Working…"]);
  });

  it("settles a chain that already streamed content instead of shimmering it", () => {
    render(Harness, {
      props: {
        conversationId: "chain-compacting-content",
        core,
        turn: compacting([liveItem(0, "Editing the page")]),
        row: chainRow({ live: true, complete: false, itemCount: 1 }),
      },
      context: createZero().context,
    });

    expect(expanded()).toBe("false");
    expect(shimmering()).toEqual([]);
  });
});

describe("ChainSegmentRow send reveal", () => {
  const held = (container: HTMLElement) => rowRoot(container).classList.contains("opacity-0");

  it("never holds a chain that already streamed something in", () => {
    const view = render(Harness, {
      props: {
        conversationId: "chain-reveal-streamed",
        core,
        turn: turnView({
          chainsActive: true,
          revealPending: true,
          liveItems: [liveItem(0, "Editing the page")],
        }),
        row: chainRow({ live: true, complete: false, itemCount: 1 }),
      },
      context: createZero().context,
    });

    expect(held(view.container)).toBe(false);
  });

  it("releases the hold the moment the model streams, without waiting out the timer", async () => {
    const props = {
      conversationId: "chain-reveal-release",
      core,
      turn: turnView({ chainsActive: true, revealPending: true }),
      row: pendingChain(),
    };
    const view = render(Harness, { props, context: createZero().context });

    expect(held(view.container)).toBe(true);

    await view.rerender({
      ...props,
      turn: turnView({
        chainsActive: true,
        revealPending: true,
        liveItems: [liveItem(0, "Editing the page")],
      }),
      row: chainRow({ live: true, complete: false, itemCount: 1 }),
    });

    expect(held(view.container)).toBe(false);
  });
});

describe("ChainSegmentRow load failure", () => {
  it("announces that the steps could not load", async () => {
    const zero = createZero();

    zero.chainItems.current = [];
    zero.chainItems.details = ERRORED;

    render(Harness, {
      props: { conversationId: "chain-failed", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");
    expect(screen.getByRole("status").textContent).toContain("Couldn't load these steps.");
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
  });

  const openFailedChain = async (conversationId: string) => {
    const zero = createZero();

    zero.chainItems.current = [];
    zero.chainItems.details = ERRORED;

    render(Harness, {
      props: { conversationId, core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    zero.startNextLoadUnknown();
    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    return zero;
  };

  it("keeps the failure open and busy while a retry runs, then shows the steps in place", async () => {
    const zero = await openFailedChain("chain-retry-steps");

    expect(expanded()).toBe("true");
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Loading these steps…");

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;
    flushSync();

    expect(expanded()).toBe("true");
    expect(steps()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("shows the failure again in place when the retry fails", async () => {
    const zero = await openFailedChain("chain-retry-failed");

    zero.chainItems.details = { ...ERRORED };
    flushSync();

    expect(expanded()).toBe("true");
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Couldn't load these steps.");
  });
});

describe("ChainSegmentRow send reveal across the turn", () => {
  const emptyOpening = () => chainRow({ live: true, complete: true, itemCount: 0 });

  it("stops holding an empty opening chain once the reply's text renders", () => {
    const view = render(Harness, {
      props: {
        conversationId: "chain-reveal-text",
        core: coreWith([textTailRow]),
        turn: turnView({ chainsActive: true, revealPending: true }),
        row: emptyOpening(),
      },
      context: createZero().context,
    });

    expect(rowRoot(view.container).classList.contains("opacity-0")).toBe(false);
  });

  it("stops holding once the persisted summary carries text", () => {
    const view = render(Harness, {
      props: {
        conversationId: "chain-reveal-summary",
        core,
        turn: {
          ...turnView({ chainsActive: true, revealPending: true }),
          summary: { lastText: "Straight to the answer." } as TurnView["summary"],
        },
        row: emptyOpening(),
      },
      context: createZero().context,
    });

    expect(rowRoot(view.container).classList.contains("opacity-0")).toBe(false);
  });

  it("keeps holding while nothing in the turn has rendered", () => {
    const view = render(Harness, {
      props: {
        conversationId: "chain-reveal-nothing",
        core,
        turn: turnView({ chainsActive: true, revealPending: true }),
        row: emptyOpening(),
      },
      context: createZero().context,
    });

    expect(rowRoot(view.container).classList.contains("opacity-0")).toBe(true);
  });
});

describe("ChainSegmentRow live reasoning", () => {
  class NoopResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("streams a thought's text without regrouping the chain", async () => {
    const part = $state({
      type: "reasoning",
      state: "streaming",
      text: "Reading the row model",
      startedAt: Date.now(),
    });
    const thought: LiveItem = {
      key: `${MESSAGE_ID}:0`,
      partIndex: 0,
      stepIndex: 0,
      hidden: false,
      part: part as unknown as LivePart,
      preview: {
        type: "reasoning",
        text: "",
        state: "streaming",
        headed: false,
        empty: false,
        hasDetail: true,
      },
    };

    render(Harness, {
      props: {
        conversationId: "chain-live-reasoning",
        core,
        turn: turnView({ chainsActive: true, liveItems: [thought] }),
        row: chainRow({ live: true, complete: false, itemCount: 1 }),
      },
      context: createZero().context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    const before = grouping.calls;

    part.text = `${part.text} and the list that measures it`;
    flushSync();

    expect(grouping.calls).toBe(before);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain("and the list that measures it"),
    );
  });

  it("names a streaming thought after its heading as soon as the heading closes", async () => {
    const turns = new LiveTurns("chain-live-heading");
    const thought = { type: "reasoning" as const, state: "streaming" as const, text: "" };
    const message: AgentUIMessage = { id: MESSAGE_ID, role: "assistant", parts: [] };
    const stream = (delta: string) => {
      thought.text += delta;
      turns.flush([message]);
      flushSync();
    };

    turns.setPersisted(MESSAGE_ID, {
      parentEvent: { id: "event-turn", sortPath: "0001" },
      persistedSteps: 1,
      persistedParts: ANCHOR,
      lastSegment: {
        anchor: ANCHOR - 1,
        kind: "text",
        complete: true,
        firstStepIndex: 0,
        lastStepIndex: 0,
        summary: null,
      },
      chainCount: 1,
      fileChangeFingerprints: [],
    });
    turns.flush([message]);
    turns.cursor({ messageId: MESSAGE_ID, step: 1, partIndex: ANCHOR });
    message.parts.push({ type: "step-start" }, thought);
    turns.flush([message]);

    render(Harness, {
      props: {
        conversationId: "chain-live-heading",
        core,
        turn: {
          ...turnView({ chainsActive: true }),
          liveItems: (anchor) => turns.liveItems(MESSAGE_ID, anchor),
        },
        row: chainRow({ live: true, complete: false, itemCount: 1 }),
      },
      context: createZero().context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    stream("**Taking ");
    stream("it ");

    expect(screen.queryByRole("button", { name: /^Taking it slow/ })).toBeNull();

    stream("slow**\nThis ");

    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: /^Taking it slow/ })).toBeTruthy(),
    );
  });
});

describe("ChainSegmentRow hover prefetch", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const pointer = (element: Element, type: string, pointerType = "mouse") => {
    const event = new Event(type);

    Object.defineProperty(event, "pointerType", { value: pointerType });
    element.dispatchEvent(event);
    flushSync();
  };

  const hover = (element: Element, pointerType = "mouse") => {
    const move = new Event("pointermove");

    pointer(element, "pointerenter", pointerType);
    Object.defineProperties(move, {
      pointerType: { value: pointerType },
      movementX: { value: 3 },
      movementY: { value: 0 },
    });
    element.dispatchEvent(move);
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
    flushSync();
  };

  const settledProps = (conversationId: string) => ({
    conversationId,
    core,
    turn: turnView(),
    row: chainRow(),
  });

  it("warms the chain's items when the pointer enters the row rather than the label", () => {
    const zero = createZero();
    const view = render(Harness, {
      props: settledProps("chain-hover-row"),
      context: zero.context,
    });

    hover(rowRoot(view.container));

    expect(zero.preload).toHaveBeenCalledOnce();
    expect(zero.preload.mock.calls[0]?.[0]).toMatchObject({
      args: { conversationId: "conversation1", segmentId: SEGMENT_ID },
    });
    expect(zero.preload.mock.calls[0]?.[1]).toEqual({ ttl: "2m" });
    expect(zero.chainItemsQueries()).toBe(0);
  });

  it("opens at once, without a busy state, once the warmed items are cached", async () => {
    const zero = createZero();
    const view = render(Harness, {
      props: settledProps("chain-hover-warm"),
      context: zero.context,
    });

    hover(rowRoot(view.container));

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");
    expect(document.querySelector("[aria-busy]")).toBeNull();
    expect(shimmering()).toEqual([]);
    expect(steps()).toHaveLength(2);
  });

  it("drops the warm-up and opens nothing when the pointer leaves first", () => {
    const zero = createZero();
    const view = render(Harness, {
      props: settledProps("chain-hover-leave"),
      context: zero.context,
    });
    const root = rowRoot(view.container);

    hover(root);
    pointer(root, "pointerleave");

    expect(zero.releases[0]).toHaveBeenCalledOnce();
    expect(expanded()).toBe("false");
    expect(zero.chainItemsQueries()).toBe(0);
    expect(steps()).toHaveLength(0);
  });

  it("does not warm the items on a touch that only passes over the row", () => {
    const zero = createZero();
    const view = render(Harness, {
      props: settledProps("chain-hover-touch"),
      context: zero.context,
    });

    hover(rowRoot(view.container), "touch");

    expect(zero.preload).not.toHaveBeenCalled();
  });
});

describe("ChainSegmentRow height motion", () => {
  interface MotionCall {
    keyframes: Keyframe[];
    animation: { cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null };
  }

  const motions: MotionCall[] = [];

  beforeEach(() => {
    motions.length = 0;
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value(keyframes: Keyframe[]) {
        const animation = { cancel: vi.fn(), onfinish: null };

        motions.push({ keyframes, animation });

        return animation;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.querySelectorAll("[data-part-activity]").length * 20;
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
    Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  });

  const heightMotions = () => motions.filter(({ keyframes }) => "height" in (keyframes[0] ?? {}));

  it("measures the body with every step in place when it opens", async () => {
    const zero = createZero();

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;

    render(Harness, {
      props: { conversationId: "chain-motion-open", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");
    expect(heightMotions().map(({ keyframes }) => keyframes.map(({ height }) => height))).toEqual([
      ["0px", "40px"],
    ]);
  });

  it("keeps the steps on screen until the closing height animation ends", async () => {
    const zero = createZero();

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;

    render(Harness, {
      props: { conversationId: "chain-motion-close", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);
    await fireEvent.click(trigger() as HTMLButtonElement);

    const closing = heightMotions().at(-1);

    expect(expanded()).toBe("false");
    expect(closing?.keyframes.at(-1)?.height).toBe("0px");
    expect(steps()).toHaveLength(2);

    closing?.animation.onfinish?.();
    flushSync();

    expect(steps()).toHaveLength(0);
  });

  it("animates a live chain closing on completion with its steps still measured", async () => {
    const props = {
      conversationId: "chain-motion-live",
      core,
      turn: turnView({
        chainsActive: true,
        liveItems: [liveItem(0, "Reading"), liveItem(1, "Editing")],
      }),
      row: chainRow({ live: true, complete: false }),
    };
    const view = render(Harness, { props, context: createZero().context });

    expect(heightMotions()).toHaveLength(0);

    await fireEvent.click(trigger() as HTMLButtonElement);
    motions.length = 0;
    await view.rerender({ ...props, row: chainRow({ live: true, complete: true }) });

    expect(heightMotions().map(({ keyframes }) => keyframes.at(-1)?.height)).toEqual(["0px"]);
    expect(steps()).toHaveLength(2);
  });
});

describe("ChainSegmentRow readiness", () => {
  it("waits for every expected step even after the query reports complete", async () => {
    const zero = createZero();

    render(Harness, {
      props: { conversationId: "chain-partial", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    zero.chainItems.current = [];
    zero.chainItems.details = COMPLETE;
    flushSync();

    expect(expanded()).toBe("false");

    zero.chainItems.current = [itemRow(0, "Read")];
    flushSync();

    expect(expanded()).toBe("false");

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    flushSync();

    expect(expanded()).toBe("true");
    expect(steps()).toHaveLength(2);
  });

  it("opens with what arrived once a complete query stays short", async () => {
    vi.useFakeTimers();

    try {
      const zero = createZero();

      render(Harness, {
        props: { conversationId: "chain-short", core, turn: turnView(), row: chainRow() },
        context: zero.context,
      });

      await fireEvent.click(trigger() as HTMLButtonElement);

      zero.chainItems.current = [itemRow(0, "Read")];
      zero.chainItems.details = COMPLETE;
      flushSync();

      expect(expanded()).toBe("false");

      await vi.advanceTimersByTimeAsync(300);

      expect(expanded()).toBe("true");
      expect(steps()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ChainSegmentRow step reveal", () => {
  const revealed = () =>
    [...document.querySelectorAll(".animate-chain-step-reveal")].map(
      (node) => node.textContent ?? "",
    );

  it("fades in only the steps that arrive after the list mounted", async () => {
    const first = liveItem(0, "Reading the row model");
    const props = {
      conversationId: "chain-reveal-new",
      core,
      turn: turnView({ chainsActive: true, liveItems: [first] }),
      row: chainRow({ live: true, complete: false, itemCount: 1 }),
    };
    const view = render(Harness, { props, context: createZero().context });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(revealed()).toEqual([]);

    await view.rerender({
      ...props,
      turn: turnView({ chainsActive: true, liveItems: [first, liveItem(1, "Editing the page")] }),
      row: chainRow({ live: true, complete: false, itemCount: 2 }),
    });

    expect(revealed()).toHaveLength(1);
    expect(revealed()[0]).toContain("Editing the page");
  });

  it("keeps the first live step collapsed when it arrives", async () => {
    const props = {
      conversationId: "chain-reveal-first",
      core,
      turn: turnView({ chainsActive: true }),
      row: pendingChain(),
    };
    const view = render(Harness, { props, context: createZero().context });

    await view.rerender({
      ...props,
      turn: turnView({ chainsActive: true, liveItems: [liveItem(0, "Reading the row model")] }),
      row: chainRow({ live: true, complete: false, itemCount: 1 }),
    });

    expect(expanded()).toBe("false");
    expect(revealed()).toEqual([]);
  });

  it("does not fade existing steps again when the chain is reopened", async () => {
    const first = liveItem(0, "Reading the row model");
    const props = {
      conversationId: "chain-reveal-reopen",
      core,
      turn: turnView({ chainsActive: true, liveItems: [first] }),
      row: chainRow({ live: true, complete: false, itemCount: 1 }),
    };
    const view = render(Harness, { props, context: createZero().context });

    await fireEvent.click(trigger() as HTMLButtonElement);
    await view.rerender({
      ...props,
      turn: turnView({ chainsActive: true, liveItems: [first, liveItem(1, "Editing the page")] }),
      row: chainRow({ live: true, complete: false, itemCount: 2 }),
    });
    await fireEvent.click(trigger() as HTMLButtonElement);
    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(steps()).toHaveLength(2);
    expect(revealed()).toEqual([]);
  });

  it("waits for a running chain's persisted steps after a remount and fades only later steps", async () => {
    const zero = createZero();
    const latest = liveItem(2, "Running the tests");
    const props = {
      conversationId: "chain-reveal-reload",
      core,
      turn: turnView({ chainsActive: true, liveItems: [latest] }),
      row: chainRow({ complete: false, itemCount: 2 }),
    };
    const view = render(Harness, { props, context: zero.context });

    expect(expanded()).toBe("false");
    expect(steps()).toHaveLength(0);

    await fireEvent.click(trigger() as HTMLButtonElement);

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;
    flushSync();

    expect(expanded()).toBe("true");
    expect(steps()).toHaveLength(3);
    expect(revealed()).toEqual([]);

    await view.rerender({
      ...props,
      turn: turnView({
        chainsActive: true,
        liveItems: [latest, liveItem(3, "Opening the pull request")],
      }),
    });

    expect(revealed()).toHaveLength(1);
    expect(revealed()[0]).toContain("Opening the pull request");
  });

  it("does not fade in persisted steps that load after the list mounted", async () => {
    const zero = createZero();

    zero.chainItems.current = [];
    zero.chainItems.details = ERRORED;

    render(Harness, {
      props: {
        conversationId: "chain-reveal-retry",
        core,
        turn: turnView({ chainsActive: true, liveItems: [liveItem(2, "Running the tests")] }),
        row: chainRow({ complete: false, itemCount: 2 }),
      },
      context: zero.context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(expanded()).toBe("true");

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    zero.chainItems.current = [itemRow(0, "Read"), itemRow(1, "Edited")];
    zero.chainItems.details = COMPLETE;
    flushSync();

    expect(steps()).toHaveLength(3);
    expect(revealed()).toEqual([]);
  });
});

describe("ChainSegmentRow header motion", () => {
  const chevron = () => trigger()?.querySelector("svg");
  const visibleText = (node: Element) =>
    [...node.childNodes]
      .filter((child) => !(child instanceof Element && child.classList.contains("sr-only")))
      .map((child) => child.textContent)
      .join("");

  it("crossfades the working label into the summary when the chain settles", async () => {
    vi.useFakeTimers();

    try {
      const props = {
        conversationId: "chain-settle-swap",
        core,
        turn: turnView({ chainsActive: true, liveItems: [liveItem(0, "Reading")] }),
        row: chainRow({ live: true, complete: false, itemCount: 1, durationMs: 4000 }),
      };
      const view = render(Harness, { props, context: createZero().context });

      await view.rerender({
        ...props,
        row: chainRow({ live: true, complete: true, itemCount: 1, durationMs: 4000 }),
      });

      const leaving = [...(trigger()?.querySelectorAll(".opacity-0") ?? [])];

      expect(leaving.map((node) => node.getAttribute("aria-hidden"))).toEqual(["true"]);
      expect(leaving.map(visibleText)).toEqual(["Working… (4s)"]);
      expect(trigger()?.querySelector(".animate-chain-settle-in")?.textContent).toContain(
        "Worked for 4s.",
      );

      await vi.advanceTimersByTimeAsync(150);

      expect(trigger()?.textContent).not.toContain("Working…");
      expect(trigger()?.querySelector(".animate-chain-settle-in")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the ticking duration out of the trigger's accessible name", () => {
    const view = render(Harness, {
      props: {
        conversationId: "chain-ticking-name",
        core,
        turn: {
          ...turnView({ chainsActive: true, liveItems: [liveItem(0, "Reading")] }),
          timing: { startedAt: Date.now() - 12_000, steps: [{ startedAt: Date.now() - 12_000 }] },
        },
        row: chainRow({ live: true, complete: false, itemCount: 1 }),
      },
      context: createZero().context,
    });

    const visible = trigger()?.querySelector("span[aria-hidden='true']");

    expect(view.container.contains(visible ?? null)).toBe(true);
    expect(visible?.textContent).toMatch(/\d+s/);
    expect(trigger()?.querySelector(".sr-only")?.textContent).toBe("Working…");
  });

  it("fades the chevron in when the working line becomes an expandable header", async () => {
    const props = {
      conversationId: "chain-chevron-in",
      core,
      turn: turnView({ chainsActive: true }),
      row: pendingChain(),
    };
    const view = render(Harness, { props, context: createZero().context });

    await view.rerender({
      ...props,
      turn: turnView({ chainsActive: true, liveItems: [liveItem(0, "Reading")] }),
      row: chainRow({ live: true, complete: false, itemCount: 1 }),
    });

    expect(chevron()?.classList.contains("animate-chain-chevron-in")).toBe(true);
  });

  it("does not fade the chevron of a chain that mounted with its steps", () => {
    render(Harness, {
      props: { conversationId: "chain-chevron-still", core, turn: turnView(), row: chainRow() },
      context: createZero().context,
    });

    expect(chevron()?.classList.contains("animate-chain-chevron-in")).toBe(false);
  });
});

describe("ChainSegmentRow status", () => {
  it("keeps one status region from mount and offers a retry when loading fails", async () => {
    const zero = createZero();

    render(Harness, {
      props: { conversationId: "chain-status-retry", core, turn: turnView(), row: chainRow() },
      context: zero.context,
    });

    expect(screen.getByRole("status").textContent).toBe("");

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(screen.getByRole("status").textContent).toBe("Loading these steps…");

    zero.chainItems.details = ERRORED;
    flushSync();

    expect(screen.getByRole("status").textContent).toBe("Couldn't load these steps.");

    const queriesBefore = zero.chainItemsQueries();

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(zero.chainItemsQueries()).toBeGreaterThan(queriesBefore);
  });
});

describe("ChainSegmentRow harness turns", () => {
  class NoopResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const harnessCore = {
    conversationId: "conversation1",
    conversationType: "claudeCode",
    turns: { tailRows: [] },
  } as unknown as ConversationCore;

  const harnessTool = (type: string, fields: Record<string, unknown>) => ({
    type,
    state: "output-available",
    providerExecuted: true,
    ...fields,
  });

  const visibleItems = (parts: readonly unknown[]) =>
    foldAssistantTranscript(parts as TranscriptPart[]).items.filter(({ hidden }) => !hidden);

  const harnessItemRows = (parts: readonly unknown[]) =>
    visibleItems(parts).map((item) => ({
      id: transcriptItemId(MESSAGE_ID, item.partIndex),
      partIndex: item.partIndex,
      stepIndex: item.stepIndex,
      type: item.part.type,
      toolCallId: "toolCallId" in item.part ? item.part.toolCallId : null,
      hidden: false,
      preview: projectItemPreview(item),
    }));

  const harnessLiveItems = (parts: readonly unknown[]): LiveItem[] =>
    visibleItems(parts).map((item) => ({
      key: transcriptItemId(MESSAGE_ID, item.partIndex),
      partIndex: item.partIndex,
      stepIndex: item.stepIndex,
      hidden: false,
      part: (item.displayPart ?? item.part) as LivePart,
      preview: projectItemPreview(item),
    }));

  interface OpenHarnessChainOptions {
    conversationId: string;
    parts: readonly unknown[];
    turn?: TurnView;
  }

  const openHarnessChain = async ({
    conversationId,
    parts,
    turn = turnView(),
  }: OpenHarnessChainOptions) => {
    const zero = createZero();
    const rows = harnessItemRows(parts);

    render(Harness, {
      props: {
        conversationId,
        core: harnessCore,
        turn,
        row: chainRow({ complete: !turn.turnActive, itemCount: rows.length }),
      },
      context: zero.context,
    });

    if (expanded() === "false") await fireEvent.click(trigger() as HTMLButtonElement);

    zero.chainItems.current = rows;
    zero.chainItems.details = COMPLETE;
    flushSync();

    return zero;
  };

  const rowWrappers = () => [...document.querySelectorAll("[class*='contain:layout_style']")];
  const labels = () => steps().map((step) => step.textContent?.replace(/\s+/gu, " ").trim());

  it("renders a persisted Claude Code turn from its previews as our own rows", async () => {
    await openHarnessChain({
      conversationId: "harness-previews",
      parts: HARNESS_CLAUDE_TURN_PARTS,
    });

    expect(expanded()).toBe("true");
    expect(labels()).toStrictEqual([
      "Created spike-notes.md. +1",
      "Reasoned.",
      "Read spike-notes.md.",
      "Ran uname -a && ls -la.",
      "Edited spike-notes.md. +1 −1",
      "Reasoned.",
      "Searched files for “beta”.",
    ]);
  });

  it("times a command from the turn's tool timing", async () => {
    await openHarnessChain({
      conversationId: "harness-timing",
      parts: HARNESS_CLAUDE_TURN_PARTS,
      turn: {
        ...turnView(),
        toolTiming: { toolu_013pt3Hpez8bUkn9bRvTdx2p: { startedAt: 1000, finishedAt: 3300 } },
      },
    });

    expect(labels()).toContain("Ran uname -a && ls -la in 2s.");
  });

  it("projects an expanded command's detail before the command row reads it", async () => {
    const command = `pnpm vitest run ${Array.from({ length: 24 }, (_, index) => `src/lib/rows/case${index}.test.ts`).join(" ")}`;
    const raw = harnessTool("tool-bash", {
      toolCallId: "toolu_long_command",
      input: { command, description: "Run the row tests" },
      output: { stdout: "ok", stderr: "", interrupted: false, isImage: false },
    });
    const zero = await openHarnessChain({
      conversationId: "harness-detail",
      parts: [{ type: "step-start" }, raw],
    });
    const titled = () => document.querySelector<HTMLElement>("[data-part-activity] [title]");

    expect(command.length).toBeGreaterThan(PREVIEW_COMMAND_MAX_LENGTH);
    expect(titled()?.title).not.toBe(command);

    await fireEvent.click(titled()?.closest("button") as HTMLButtonElement);

    zero.itemDetail.current = {
      itemId: transcriptItemId(MESSAGE_ID, 1),
      conversationId: "conversation1",
      part: raw,
    };
    zero.itemDetail.details = COMPLETE;
    flushSync();

    expect(titled()?.title).toBe(command);
  });

  it("keeps the rows split from one shell command under keys of their own", async () => {
    await openHarnessChain({
      conversationId: "harness-split",
      parts: [
        { type: "step-start" },
        harnessTool("tool-bash", {
          toolCallId: "call_read_then_search",
          input: {
            command: "/bin/bash -lc 'cat src/a.ts && rg retry src'",
            commandActions: [
              { type: "read", command: "cat src/a.ts", name: "a.ts", path: "src/a.ts" },
              { type: "search", command: "rg retry src", query: "retry", path: "src" },
            ],
          },
          output: { exitCode: 0, output: "", status: "completed" },
        }),
      ],
    });

    expect(labels()).toStrictEqual(["Read src/a.ts.", "Searched files for “retry”."]);
  });

  it("folds adjacent subagents into one group row", async () => {
    const subagent = (toolCallId: string, description: string) =>
      harnessTool("tool-Agent", {
        toolCallId,
        input: { description, prompt: `${description}.`, subagent_type: "Explore" },
        output: { status: "completed", agentId: `${toolCallId}agent` },
      });

    await openHarnessChain({
      conversationId: "harness-subagents",
      parts: [
        { type: "step-start" },
        subagent("toolu_agent_1", "Map the command rows"),
        subagent("toolu_agent_2", "Find every queue row"),
      ],
    });

    expect(rowWrappers()).toHaveLength(1);
    expect(rowWrappers()[0]?.textContent).toMatch(/subagents/u);
  });

  it("leaves a lone subagent as its own step", async () => {
    await openHarnessChain({
      conversationId: "harness-lone-subagent",
      parts: [
        { type: "step-start" },
        harnessTool("tool-Agent", {
          toolCallId: "toolu_lone_agent",
          input: { description: "Map the command rows", prompt: "Map the command rows." },
          output: { status: "completed", agentId: "loneagent" },
        }),
      ],
    });

    expect(labels()).toHaveLength(1);
    expect(labels()[0]).toContain("a subagent to map the command rows");
  });

  const unfinishedRead = harnessTool("tool-read", {
    toolCallId: "toolu_unfinished_read",
    state: "input-available",
    input: { file_path: "src/lib/retry.ts" },
  });

  it("streams a live harness step as running", async () => {
    const parts = [{ type: "step-start" }, unfinishedRead];

    render(Harness, {
      props: {
        conversationId: "harness-live",
        core: harnessCore,
        turn: turnView({ chainsActive: true, liveItems: harnessLiveItems(parts) }),
        row: chainRow({ live: true, complete: false, itemCount: 1 }),
      },
      context: createZero().context,
    });

    await fireEvent.click(trigger() as HTMLButtonElement);

    expect(labels()).toStrictEqual(["Reading src/lib/retry.ts…"]);
  });

  it("reads a step a finished turn left running as stopped", async () => {
    await openHarnessChain({
      conversationId: "harness-stopped",
      parts: [{ type: "step-start" }, unfinishedRead],
    });

    expect(labels()).toStrictEqual(["Stopped reading src/lib/retry.ts."]);
  });

  it("leaves a running step of the live turn running", async () => {
    await openHarnessChain({
      conversationId: "harness-running",
      parts: [{ type: "step-start" }, unfinishedRead],
      turn: turnView({ chainsActive: true }),
    });

    expect(labels()).toStrictEqual(["Reading src/lib/retry.ts…"]);
  });

  it("counts subagents and web searches from the summary and the live patch", () => {
    render(Harness, {
      props: {
        conversationId: "harness-facts",
        core: harnessCore,
        turn: turnView({
          patch: {
            complete: true,
            lastStepIndex: 0,
            added: {
              itemCount: 1,
              toolCalls: [],
              connectedSlugs: [],
              questionCount: 0,
              subagentCount: 1,
            },
          },
        }),
        row: chainRow({ durationMs: 4000, facts: { subagentCount: 2, webSearchCount: 1 } }),
      },
      context: createZero().context,
    });

    expect(trigger()?.textContent).toContain("Searched the web.");
    expect(trigger()?.textContent).toMatch(/ran 3 subagents/iu);
  });
});
