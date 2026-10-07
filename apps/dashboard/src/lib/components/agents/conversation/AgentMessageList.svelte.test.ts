import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { AgentEventRow, AgentStartRow } from "$lib/components/agents/model";
import type { TurnView } from "$lib/components/agents/turns";
import type { GetPageQuery } from "$lib/components/zero";
import type { ConversationCore } from "./conversationCore.svelte";
import { m } from "@reintersect/copy/messages";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildSortPath,
} from "@reintersect/database/agentTranscript";
import { MANUAL_COMPACTION_STALE_MS } from "@reintersect/database/browser";
import { getAgentConversationOpenQueries } from "@reintersect/zero";
import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentEventKey, agentTurnEndKey, compareAgentRows } from "$lib/components/agents/model";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
import AgentMessageList from "./AgentMessageList.svelte";

const { listProps, permalink, listState } = vi.hoisted(() => ({
  listProps: { current: undefined as Record<string, unknown> | undefined },
  permalink: { id: null as string | null },
  listState: { showSkeleton: false },
}));

vi.mock("$lib/components/zero", async () => {
  const Fixture = (await import("./CompactionListFixture.svelte")).default as unknown as (
    anchor: unknown,
    props: Record<string, unknown>,
  ) => unknown;

  return {
    ZeroVirtualListTailed: (anchor: unknown, props: Record<string, unknown>) => {
      listProps.current = props;

      return Fixture(anchor, Object.assign(props, { showListSkeleton: listState.showSkeleton }));
    },
  };
});
vi.mock("$lib/components/agents/messages", async () => ({
  UserMessage: (await import("./CompactionMessageFixture.svelte")).default,
  formatDuration: (await import("$lib/components/agents/messages/chainSummary")).formatDuration,
}));
vi.mock("$lib/components/agents/rows/ChainSegmentRow.svelte", async () => ({
  default: (await import("./SegmentRowFixture.test.svelte")).default,
}));
vi.mock("$lib/components/agents/rows/TextSegmentRow.svelte", async () => ({
  default: (await import("./SegmentRowFixture.test.svelte")).default,
}));
vi.mock("$lib/components/agents/rows/DataSegmentRow.svelte", async () => ({
  default: (await import("./SegmentRowFixture.test.svelte")).default,
}));
vi.mock("$lib/components/agents/rows/TurnFooterRow.svelte", async () => ({
  default: (await import("./SegmentRowFixture.test.svelte")).default,
}));
vi.mock("$lib/hooks", () => ({ usePermalinkHash: () => permalink }));

const NOW = 2 * MANUAL_COMPACTION_STALE_MS;

const TURN_SORT_PATH = "01JAAAAAAAAAAAAAAAAAAAAAAA";

const MESSAGE_ID = "assistant1";

const userEvent: AgentEventRow = {
  id: "userevent",
  sortPath: "01HAAAAAAAAAAAAAAAAAAAAAAA",
  parentId: null,
  userMessage: { id: "user1", content: { type: "doc" }, createdAt: NOW },
};

const headEvent: AgentEventRow = {
  id: "headevent",
  sortPath: TURN_SORT_PATH,
  parentId: null,
  assistantMessage: { id: MESSAGE_ID, message: {}, createdAt: NOW },
};

const segmentEvent = (kind: "chain" | "text" | "error" | "footer", anchor: number) => {
  const id = `segment${anchor}`;

  return {
    id,
    parentId: headEvent.id,
    sortPath: transcriptChildSortPath({
      parentSortPath: TURN_SORT_PATH,
      messageId: MESSAGE_ID,
      anchor,
    }),
    assistantSegmentId: id,
    assistantSegment: {
      id,
      conversationId: "conversation1",
      assistantMessageId: MESSAGE_ID,
      anchor,
      kind,
      complete: true,
      firstStepIndex: 0,
      lastStepIndex: 0,
      part: kind === "text" ? { type: "text", text: "Answer." } : null,
      summary: null,
    },
  } satisfies AgentEventRow;
};

const footerEvent = segmentEvent("footer", TRANSCRIPT_FOOTER_ANCHOR);

const liveTextRow = (anchor: number, messageId = MESSAGE_ID): AgentEventRow => {
  const row = segmentEvent("text", anchor);

  return { ...row, assistantSegment: { ...row.assistantSegment, assistantMessageId: messageId } };
};

const PERSISTED_TEXT = {
  anchor: 2,
  kind: "text",
  complete: true,
  firstStepIndex: 0,
  lastStepIndex: 0,
  summary: null,
} as const;

const compactionEvent = (status: "pending" | "done", createdAt = NOW - 1000): AgentEventRow => ({
  id: "compactionevent",
  sortPath: "01KAAAAAAAAAAAAAAAAAAAAAAA",
  parentId: null,
  systemEvent: {
    id: "compactionsystem",
    kind: "compaction",
    actorId: null,
    createdAt,
    updatedAt: createdAt,
    data: status === "pending" ? { status } : { status, summary: "Summary", durationMs: 5400 },
  },
});

const turnFixture = (summary?: Partial<TranscriptSummary>): TurnView => ({
  messageId: MESSAGE_ID,
  isLatest: true,
  turnActive: false,
  chainsActive: false,
  settled: true,
  continuesBelow: false,
  message: undefined,
  summary: summary as TranscriptSummary | undefined,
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

interface CoreFixtureOptions {
  rows: readonly AgentEventRow[];
  working?: boolean;
  summary?: Partial<TranscriptSummary>;
}

const coreFixture = ({ rows, working = false, summary }: CoreFixtureOptions) =>
  ({
    conversationId: "conversation1",
    turnPhase: working ? "working" : "settled",
    turnSettled: !working,
    turns: {
      listTailRows: rows,
      lastAssistantMessageId: MESSAGE_ID,
      view: () => turnFixture(summary),
    },
  }) as unknown as ConversationCore;

const renderList = (options: CoreFixtureOptions) =>
  render(AgentMessageList, { core: coreFixture(options), scroller: null, endInset: 0 });

const listProp = <T>(name: string) => listProps.current?.[name] as T;

const footer = () => screen.getByTestId(footerEvent.assistantSegment.id);

interface QueryIdentitySource {
  query: { queryName: string };
  args: unknown;
}

const queryIdentity = (request: unknown) => {
  const { query, args } = request as QueryIdentitySource;

  return `${query.queryName}:${JSON.stringify(args)}`;
};

beforeEach(() => {
  permalink.id = null;
  listState.showSkeleton = false;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  listState.showSkeleton = false;
  vi.useRealTimers();
});

describe("AgentMessageList rows", () => {
  it("renders every transcript row kind in order", async () => {
    const { container } = renderList({
      rows: [
        userEvent,
        headEvent,
        segmentEvent("chain", 0),
        segmentEvent("text", 1),
        segmentEvent("error", 2),
        footerEvent,
        compactionEvent("done"),
      ],
    });
    await tick();

    expect(screen.getByTestId("user1").closest("[data-permalink-ring]")).not.toBeNull();
    expect(container.querySelector(`[data-vrow-key="${MESSAGE_ID}"] .h-2`)).not.toBeNull();
    expect(
      container
        .querySelector(`[data-vrow-key="${MESSAGE_ID}"]`)
        ?.firstElementChild?.hasAttribute("aria-hidden"),
    ).toBe(false);
    expect(screen.getByTestId("segment0").dataset.kind).toBe("chain");
    expect(screen.getByTestId("segment1").dataset.kind).toBe("text");
    expect(screen.getByTestId("segment2").dataset.kind).toBe("error");
    expect(footer().dataset.kind).toBe("footer");
    expect(screen.getByText("Compacted context. (5s)").isConnected).toBe(true);
  });

  it("renders a pending send as a prompt keyed by its message", async () => {
    const pending: AgentEventRow = {
      id: "01KAAAAAAAAAAAAAAAAAAAAAAA",
      sortPath: "01KAAAAAAAAAAAAAAAAAAAAAAA",
      localMessage: { id: "pending1", role: "user", parts: [] },
    };
    const { container } = renderList({ rows: [headEvent, footerEvent, pending] });
    await tick();

    expect(container.querySelector('[data-vrow-key="pending1"]')).not.toBeNull();
    expect(screen.getByTestId("pending1").closest("[data-permalink-ring]")).not.toBeNull();
  });

  it("rings the whole turn from its head when the permalink names it", async () => {
    permalink.id = MESSAGE_ID;

    const { container } = renderList({ rows: [headEvent, segmentEvent("text", 1), footerEvent] });
    await tick();

    const ring = container.querySelector<HTMLElement>(
      `[data-vrow-key="${MESSAGE_ID}"] [data-permalink-ring]`,
    );

    expect(ring?.style.height).toBe("640px");
    expect(ring?.getAttribute("aria-hidden")).toBe("true");
    expect(ring?.parentElement?.hasAttribute("data-turn-head")).toBe(true);
    expect(ring?.parentElement?.hasAttribute("aria-hidden")).toBe(false);
  });

  it("leaves turn heads unringed without a permalink", async () => {
    const { container } = renderList({ rows: [headEvent, footerEvent] });
    await tick();

    expect(container.querySelector(`[data-vrow-key="${MESSAGE_ID}"] [data-permalink-ring]`)).toBe(
      null,
    );
  });
});

describe("AgentMessageList compaction spacing", () => {
  it("tightens the prompt and the footer before a completed marker", async () => {
    const laterCompaction = { ...compactionEvent("done"), id: "latercompactionevent" };

    renderList({
      rows: [userEvent, compactionEvent("done"), headEvent, footerEvent, laterCompaction],
    });
    await tick();

    expect(
      screen.getByTestId("user1").closest("[data-permalink-ring]")?.classList.contains("pb-2"),
    ).toBe(true);
    expect(footer().dataset.compact).toBe("true");
  });

  it("expires a pending marker and restores the footer's spacing in the same update", async () => {
    renderList({
      working: true,
      rows: [
        headEvent,
        footerEvent,
        compactionEvent("pending", NOW - MANUAL_COMPACTION_STALE_MS + 1000),
      ],
    });
    await tick();

    expect(screen.getByText(/^Compacting context/).isConnected).toBe(true);
    expect(footer().dataset.compact).toBe("true");

    await vi.advanceTimersByTimeAsync(1000);

    expect(screen.queryByText(/^Compacting context/)).toBeNull();
    expect(footer().dataset.compact).toBe("false");
  });

  it.each([
    { working: false, heartbeatAt: NOW - 1000 },
    { working: true, heartbeatAt: NOW - MANUAL_COMPACTION_STALE_MS },
  ])("keeps ordinary spacing when the marker starts hidden", async ({ working, heartbeatAt }) => {
    renderList({ working, rows: [userEvent, compactionEvent("pending", heartbeatAt)] });
    await tick();

    expect(screen.queryByText(/^Compacting context/)).toBeNull();
    expect(
      screen.getByTestId("user1").closest("[data-permalink-ring]")?.classList.contains("pb-12"),
    ).toBe(true);
  });

  it("cancels expiry timers when navigation unmounts the list", async () => {
    renderList({ working: true, rows: [headEvent, footerEvent, compactionEvent("pending")] });
    await tick();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    cleanup();
    await tick();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("AgentMessageList row estimates", () => {
  const openChain = {
    ...segmentEvent("chain", 3),
    assistantSegment: {
      ...segmentEvent("chain", 3).assistantSegment,
      complete: false,
      summary: { itemCount: 5 },
    },
  };

  it("opens the live turn's unfinished chain and closes it once the turn settles", async () => {
    const estimate = () => listProp<(row: AgentEventRow) => number>("estimateRowSize");

    renderList({ working: true, rows: [headEvent, openChain, footerEvent] });
    await tick();

    expect(estimate()(openChain)).toBe(44 + 12 + 28 * 5);

    cleanup();
    renderList({ rows: [headEvent, openChain, footerEvent] });
    await tick();

    expect(estimate()(openChain)).toBe(44);
  });

  it("prices and spaces the first half of a split reply from the loaded rows", async () => {
    const secondHead: AgentEventRow = {
      ...headEvent,
      id: "secondheadevent",
      sortPath: "01KBAAAAAAAAAAAAAAAAAAAAAA",
      assistantMessage: { id: "assistant2", message: {}, createdAt: NOW },
    };

    renderList({ rows: [headEvent, footerEvent, compactionEvent("done"), secondHead] });
    await tick();

    expect(listProp<(row: AgentEventRow) => number>("estimateRowSize")(footerEvent)).toBe(8);
    expect(footer().dataset.continuesBelow).toBe("true");
  });
});

describe("AgentMessageList virtual list contract", () => {
  it("sorts, keys, groups and prices rows through the transcript row model", async () => {
    const rows = [headEvent, footerEvent];

    renderList({ rows });
    await tick();

    expect(listProp("tailRows")).toBe(rows);
    expect(listProp("getRowKey")).toBe(agentEventKey);
    expect(listProp("compareRows")).toBe(compareAgentRows);
    expect(listProp("groupEndKey")).toBe(agentTurnEndKey);
    expect(listProp("itemSize")).toBe(40);
    expect(listProp("pageSize")).toBe(200);
    expect(listProp("lookaheadViewports")).toBe(4);
    expect(listProp("overscan")).toBe(1);

    await vi.advanceTimersByTimeAsync(250);

    expect(listProp("overscan")).toBe(12);
  });

  it("boots from the same first page the conversation prefetch warms", async () => {
    renderList({ rows: [] });
    await tick();

    const getPageQuery = listProp<GetPageQuery<AgentEventRow, AgentStartRow>>("getPageQuery");
    const { query } = getPageQuery({
      limit: listProp<number>("pageSize"),
      start: null,
      dir: "backward",
    });
    const { firstEventPage } = getAgentConversationOpenQueries({ conversationId: "conversation1" });

    expect(queryIdentity(query)).toBe(queryIdentity(firstEventPage));
  });

  it("renders message skeletons while the initial transcript loads", async () => {
    listState.showSkeleton = true;
    renderList({ rows: [] });
    await tick();

    expect(screen.getByRole("status").getAttribute("aria-label")).toBe(m.common_status_loading());
    expect(screen.getByRole("status").querySelectorAll(".shimmer-block")).toHaveLength(8);
    expect(screen.getByRole("status").querySelector("svg")).toBeNull();
  });

  it("holds a persisted live row for the run and retires rows that will never reach it", async () => {
    renderList({ rows: [], summary: { lastSegment: PERSISTED_TEXT } });
    await tick();

    const retired = listProp<(row: AgentEventRow) => boolean>("isTailRowRetired");

    expect(retired(liveTextRow(2))).toBe(false);
    expect(retired(liveTextRow(3))).toBe(true);
    expect(retired(liveTextRow(2, "assistant0"))).toBe(true);
    expect(retired(userEvent)).toBe(true);
  });

  it("retires a held row once the run carries the persisted tail without it", async () => {
    renderList({
      rows: [headEvent, segmentEvent("text", 2), footerEvent],
      summary: { lastSegment: PERSISTED_TEXT },
    });
    await tick();

    const retired = listProp<(row: AgentEventRow) => boolean>("isTailRowRetired");

    expect(retired(liveTextRow(1))).toBe(true);
    expect(retired(liveTextRow(3))).toBe(true);
  });
});
