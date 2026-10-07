import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { LiveSegmentRow } from "$lib/components/agents/live";
import type { AgentEventRow, AgentSegmentRecord } from "$lib/components/agents/model/agentRow";
import type {
  AgentRowEstimateContext,
  FooterLayout,
} from "$lib/components/agents/model/agentRowLayout";
import {
  mainAgentMessagePart,
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildSortPath,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  agentEventKey,
  agentTurnEndKey,
  classifyAgentRow,
  compareAgentRows,
  joinTurnText,
  loadedTurnText,
  segmentText,
} from "$lib/components/agents/model/agentRow";
import {
  estimateAgentRowSize,
  loadedFooterLayouts,
} from "$lib/components/agents/model/agentRowLayout";

const MESSAGE_ID = "assistant1";

const TURN_SORT_PATH = "01JAAAAAAAAAAAAAAAAAAAAAAA";

const streamingAssistant = (id: string) =>
  ({
    id,
    role: "assistant",
    parts: [{ type: "text", state: "streaming", text: "partial" }],
  }) as unknown as AgentUIMessage;

const assistantEvent = (messageId: string): AgentEventRow => ({
  id: "event-1",
  sortPath: TURN_SORT_PATH,
  parentId: null,
  assistantMessage: {
    id: messageId,
    message: streamingAssistant(messageId),
    createdAt: 1000,
    feedback: [{ id: "feedback-1", rating: "Up", reason: null }],
  },
});

const userEvent = (messageId: string): AgentEventRow => ({
  id: "event-2",
  sortPath: "02",
  parentId: null,
  userMessage: { id: messageId, content: { type: "doc" }, createdAt: 2000 },
});

const segment = (
  fields: Partial<AgentSegmentRecord> & Pick<AgentSegmentRecord, "kind" | "anchor">,
) => ({
  id: `segment-${fields.anchor}`,
  conversationId: "conversation1",
  assistantMessageId: MESSAGE_ID,
  complete: true,
  firstStepIndex: 0,
  lastStepIndex: 0,
  part: null,
  summary: null,
  ...fields,
});

const segmentEvent = (fields: Parameters<typeof segment>[0]): AgentEventRow => {
  const row = segment(fields);

  return {
    id: row.id,
    parentId: "event-1",
    sortPath: transcriptChildSortPath({
      parentSortPath: TURN_SORT_PATH,
      messageId: MESSAGE_ID,
      anchor: row.anchor,
    }),
    assistantSegmentId: row.id,
    assistantSegment: row,
  };
};

const pendingEvent: AgentEventRow = {
  id: "01KAAAAAAAAAAAAAAAAAAAAAAA",
  sortPath: "01KAAAAAAAAAAAAAAAAAAAAAAA",
  localMessage: {
    id: "user9",
    role: "user",
    parts: [{ type: "data-userContent", data: { type: "doc" } }],
  },
};

const compactionEvent: AgentEventRow = {
  id: "compaction-event",
  sortPath: "03",
  parentId: null,
  systemEvent: {
    id: "compaction-system",
    kind: "compaction",
    actorId: null,
    createdAt: 1,
    updatedAt: 1,
    data: { status: "done", summary: "Summary", durationMs: 5400 },
  },
};

const executeEvent: AgentEventRow = {
  id: "execute-event",
  sortPath: "00",
  parentId: null,
  systemEvent: {
    id: "execute-system",
    kind: "execute",
    actorId: "member-1",
    createdAt: 1,
    updatedAt: 1,
    data: {
      kind: "execute",
      postId: "post-1",
      note: { type: "doc", content: [{ type: "paragraph" }] },
    },
  },
};

describe("agentEventKey", () => {
  it("keys user and turn head rows by their message id", () => {
    expect(agentEventKey(userEvent("user1"))).toBe("user1");
    expect(agentEventKey(assistantEvent(MESSAGE_ID))).toBe(MESSAGE_ID);
  });

  it("keys persisted segment rows by message and anchor", () => {
    expect(agentEventKey(segmentEvent({ kind: "chain", anchor: 3 }))).toBe(
      transcriptSegmentKey(MESSAGE_ID, 3),
    );
    expect(agentEventKey(segmentEvent({ kind: "footer", anchor: TRANSCRIPT_FOOTER_ANCHOR }))).toBe(
      transcriptSegmentKey(MESSAGE_ID, TRANSCRIPT_FOOTER_ANCHOR),
    );
  });

  it("keys a live row by its own key so the persisted row takes it over", () => {
    const persisted = segmentEvent({ kind: "text", anchor: 5 });
    const live: LiveSegmentRow = {
      id: "live-id",
      parentId: "event-1",
      sortPath: persisted.sortPath,
      assistantSegmentId: "live-id",
      assistantSegment: {
        id: "live-id",
        conversationId: "conversation1",
        assistantMessageId: MESSAGE_ID,
        anchor: 5,
        kind: "text",
        complete: true,
        firstStepIndex: 0,
        lastStepIndex: 0,
        part: { type: "text", text: "Streaming." },
        summary: null,
      },
      key: transcriptSegmentKey(MESSAGE_ID, 5),
      live: true,
    };

    expect(agentEventKey(live)).toBe(live.key);
    expect(agentEventKey(live)).toBe(agentEventKey(persisted));
  });

  it("keys a pending send by its message id so the Zero row takes it over", () => {
    expect(agentEventKey(pendingEvent)).toBe("user9");
    expect(agentEventKey(pendingEvent)).toBe(agentEventKey(userEvent("user9")));
  });

  it("falls back to the event id for compaction rows", () => {
    expect(agentEventKey(compactionEvent)).toBe("compaction-event");
  });
});

describe("classifyAgentRow", () => {
  it("detects every row kind", () => {
    expect(classifyAgentRow(userEvent("user1")).kind).toBe("user");
    expect(classifyAgentRow(assistantEvent(MESSAGE_ID))).toEqual({
      kind: "turnHead",
      messageId: MESSAGE_ID,
    });
    expect(classifyAgentRow(segmentEvent({ kind: "chain", anchor: 0 })).kind).toBe("segment");
    expect(classifyAgentRow(compactionEvent).kind).toBe("compaction");
    expect(classifyAgentRow(executeEvent)).toEqual({
      kind: "execute",
      kickoff: {
        eventId: "execute-event",
        postId: "post-1",
        startedAt: 1,
        requester: { memberId: "member-1", firstName: null, lastName: null, image: null },
        source: { kind: "conversation" },
        model: null,
        note: { type: "doc", content: [{ type: "paragraph" }] },
      },
    });
    expect(classifyAgentRow({ id: "bare", sortPath: "04" }).kind).toBe("none");
    expect(classifyAgentRow(pendingEvent)).toEqual({
      kind: "user",
      row: { messageId: "user9", message: pendingEvent.localMessage },
    });
  });
});

describe("compareAgentRows", () => {
  it("interleaves segment children between their turn and the next root", () => {
    const head = assistantEvent(MESSAGE_ID);
    const chain = segmentEvent({ kind: "chain", anchor: 0 });
    const footer = segmentEvent({ kind: "footer", anchor: TRANSCRIPT_FOOTER_ANCHOR });
    const next = { ...userEvent("user2"), sortPath: "01JBBBBBBBBBBBBBBBBBBBBBBB" };

    expect([next, footer, head, chain].sort(compareAgentRows)).toEqual([head, chain, footer, next]);
  });

  it("breaks sort path ties by id", () => {
    const left = { id: "a", sortPath: "01" };
    const right = { id: "b", sortPath: "01" };

    expect(compareAgentRows(left, right)).toBe(-1);
    expect(compareAgentRows(right, left)).toBe(1);
    expect(compareAgentRows(left, left)).toBe(0);
  });
});

describe("agentTurnEndKey", () => {
  it("maps a turn head to its footer and nothing else to a group", () => {
    expect(agentTurnEndKey(assistantEvent(MESSAGE_ID))).toBe(
      transcriptSegmentKey(MESSAGE_ID, TRANSCRIPT_FOOTER_ANCHOR),
    );
    expect(agentTurnEndKey(userEvent("user1"))).toBeUndefined();
    expect(agentTurnEndKey(segmentEvent({ kind: "chain", anchor: 0 }))).toBeUndefined();
  });
});

const SETTLED: AgentRowEstimateContext = {
  activeMessageId: undefined,
  footerLayout: () => undefined,
};

const LIVE: AgentRowEstimateContext = {
  activeMessageId: MESSAGE_ID,
  footerLayout: () => undefined,
};

const withFooterLayout = (layout: FooterLayout): AgentRowEstimateContext => ({
  ...SETTLED,
  footerLayout: (messageId) => (messageId === MESSAGE_ID ? layout : undefined),
});

const footer = (fields: Partial<AgentSegmentRecord> = {}) =>
  segmentEvent({ kind: "footer", anchor: TRANSCRIPT_FOOTER_ANCHOR, ...fields });

describe("estimateAgentRowSize", () => {
  it("prices each row kind", () => {
    expect(estimateAgentRowSize(assistantEvent(MESSAGE_ID), SETTLED)).toBe(8);
    expect(estimateAgentRowSize(userEvent("user1"), SETTLED)).toBe(96);
    expect(estimateAgentRowSize(pendingEvent, SETTLED)).toBe(96);
    expect(estimateAgentRowSize(segmentEvent({ kind: "error", anchor: 1 }), SETTLED)).toBe(96);
    expect(estimateAgentRowSize(segmentEvent({ kind: "update", anchor: 1 }), SETTLED)).toBe(96);
    expect(estimateAgentRowSize(segmentEvent({ kind: "outcome", anchor: 1 }), SETTLED)).toBe(96);
    expect(estimateAgentRowSize(compactionEvent, SETTLED)).toBe(36);
    expect(estimateAgentRowSize(executeEvent, SETTLED)).toBe(172);
  });

  it("prices a closed chain as its header, spaced below the first chain", () => {
    const summary = { itemCount: 4 };

    expect(estimateAgentRowSize(segmentEvent({ kind: "chain", anchor: 0, summary }), LIVE)).toBe(
      28,
    );
    expect(estimateAgentRowSize(segmentEvent({ kind: "chain", anchor: 5, summary }), LIVE)).toBe(
      44,
    );
  });

  it("opens only the live turn's unfinished chain", () => {
    const open = segmentEvent({
      kind: "chain",
      anchor: 5,
      complete: false,
      summary: { itemCount: 4 },
    });

    expect(estimateAgentRowSize(open, LIVE)).toBe(44 + 12 + 28 * 4);
    expect(
      estimateAgentRowSize(segmentEvent({ kind: "chain", anchor: 0, complete: false }), LIVE),
    ).toBe(28);
  });

  it("collapses an unfinished chain once its turn stopped", () => {
    const stopped = segmentEvent({
      kind: "chain",
      anchor: 5,
      complete: false,
      summary: { itemCount: 60 },
    });
    const finished = segmentEvent({
      kind: "chain",
      anchor: 5,
      complete: false,
      summary: { itemCount: 60 },
      assistantMessage: { id: MESSAGE_ID, message: {}, createdAt: 1, completedAt: 2 },
    });

    expect(estimateAgentRowSize(stopped, SETTLED)).toBe(44);
    expect(estimateAgentRowSize(finished, LIVE)).toBe(44);
    expect(
      estimateAgentRowSize(segmentEvent({ kind: "chain", anchor: 5, complete: false }), SETTLED),
    ).toBe(8);
  });

  it("prices the footer by its layout and its reactions", () => {
    const reacted = footer({
      assistantMessage: {
        id: MESSAGE_ID,
        message: {},
        createdAt: 1,
        reactions: [{ id: "reaction1", emoji: "🎉" }],
      },
    });

    expect(estimateAgentRowSize(footer(), SETTLED)).toBe(96);
    expect(estimateAgentRowSize(footer(), withFooterLayout("compact"))).toBe(56);
    expect(estimateAgentRowSize(footer(), withFooterLayout("continuing"))).toBe(8);
    expect(estimateAgentRowSize(reacted, SETTLED)).toBe(96 + 36);
    expect(estimateAgentRowSize(reacted, LIVE)).toBe(96);
  });

  it("prices text by its wrapped line count", () => {
    const text = (length: number) =>
      segmentEvent({ kind: "text", anchor: 2, part: { type: "text", text: "x".repeat(length) } });

    expect(estimateAgentRowSize(text(0), SETTLED)).toBe(16);
    expect(estimateAgentRowSize(text(85), SETTLED)).toBe(24 + 16);
    expect(estimateAgentRowSize(text(86), SETTLED)).toBe(48 + 16);
  });

  it("adds the frame and label around a message from the main agent", () => {
    const brief = segmentEvent({
      kind: "text",
      anchor: 2,
      part: mainAgentMessagePart("x".repeat(85)),
    });

    expect(estimateAgentRowSize(brief, SETTLED)).toBe(24 + 16 + 66);
  });

  it("prices a quiet agent note as one line and a failure as a card", () => {
    const error = (data: Record<string, unknown>) =>
      segmentEvent({ kind: "error", anchor: 1, part: { type: "data-agentError", data } });

    expect(
      estimateAgentRowSize(
        error({
          kind: "account-switched",
          phase: "recovered",
          title: "Continued on another account",
        }),
        SETTLED,
      ),
    ).toBe(32);
    expect(
      estimateAgentRowSize(
        error({ kind: "draft-published", phase: "recovered", title: "Opened draft PR #12" }),
        SETTLED,
      ),
    ).toBe(32);
    expect(
      estimateAgentRowSize(
        error({ kind: "provider-overloaded", phase: "failed", title: "Anthropic is overloaded" }),
        SETTLED,
      ),
    ).toBe(96);
  });
});

describe("loadedFooterLayouts", () => {
  const head = (messageId: string, sortPath: string): AgentEventRow => ({
    ...assistantEvent(messageId),
    id: `${messageId}event`,
    sortPath,
  });
  const prompt = (messageId: string, sortPath: string): AgentEventRow => ({
    ...userEvent(messageId),
    id: `${messageId}event`,
    sortPath,
  });
  const marker = (sortPath: string): AgentEventRow => ({ ...compactionEvent, sortPath });

  it("continues a reply split by a compaction and tightens one that ends before it", () => {
    const layouts = loadedFooterLayouts([
      prompt("user1", "01"),
      head("assistant1", "02"),
      segmentEvent({ kind: "footer", anchor: TRANSCRIPT_FOOTER_ANCHOR }),
      marker("03"),
      head("assistant2", "04"),
      marker("05"),
      prompt("user2", "06"),
      head("assistant3", "07"),
    ]);

    expect([...layouts]).toEqual([
      ["assistant2", "compact"],
      ["assistant1", "continuing"],
    ]);
  });

  it("knows nothing about a reply whose next row is not loaded", () => {
    expect(loadedFooterLayouts([prompt("user1", "01"), head("assistant1", "02")]).size).toBe(0);
  });
});

describe("segmentText", () => {
  it("reads a text part and ignores anything else", () => {
    expect(segmentText({ part: { type: "text", text: "Done." } })).toBe("Done.");
    expect(segmentText({ part: { type: "reasoning", text: "Hidden." } })).toBe("");
    expect(segmentText({ part: null })).toBe("");
  });
});

describe("joinTurnText", () => {
  it("joins the turn's non-empty text parts with a blank line", () => {
    expect(
      joinTurnText([
        { part: { type: "text", text: " First. " } },
        { part: { type: "text", text: "   " } },
        { part: null },
        { part: { type: "text", text: "Second." } },
      ]),
    ).toBe("First.\n\nSecond.");
  });
});

describe("loadedTurnText", () => {
  const text = (anchor: number, value: string) =>
    segmentEvent({ kind: "text", anchor, part: { type: "text", text: value } });

  it("reads a fully loaded turn's text in anchor order", () => {
    const rows = [
      assistantEvent(MESSAGE_ID),
      text(2, "Second."),
      segmentEvent({ kind: "chain", anchor: 0 }),
      text(1, "First."),
      footer(),
    ];

    expect(loadedTurnText(rows, MESSAGE_ID)).toEqual(Option.some("First.\n\nSecond."));
  });

  it("knows nothing about a turn whose head or footer is outside the loaded rows", () => {
    expect(loadedTurnText([text(1, "First."), footer()], MESSAGE_ID)).toEqual(Option.none());
    expect(loadedTurnText([assistantEvent(MESSAGE_ID), text(1, "First.")], MESSAGE_ID)).toEqual(
      Option.none(),
    );
  });

  it("ignores another turn's rows", () => {
    const rows = [assistantEvent(MESSAGE_ID), text(1, "First."), footer()];

    expect(loadedTurnText(rows, "assistant2")).toEqual(Option.none());
  });
});

describe("classifyAgentRow user rows", () => {
  it("builds a user row from its content and author", () => {
    expect(classifyAgentRow(userEvent("user1"))).toEqual({
      kind: "user",
      row: {
        messageId: "user1",
        message: {
          id: "user1",
          role: "user",
          parts: [{ type: "data-userContent", data: { type: "doc" } }],
        },
        meta: { createdAt: 2000, eventId: "event-2", sortPath: "02" },
      },
    });
  });
});
