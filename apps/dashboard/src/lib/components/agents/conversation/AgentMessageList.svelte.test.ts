import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationCore } from "./conversationCore.svelte";
import { cleanup, render, screen } from "@testing-library/svelte";
import { flushSync, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AgentEventRow,
  PENDING_COMPACTION_VISIBILITY_MAX_MS,
  toAgentRow,
} from "$lib/components/agents/model";
import AgentMessageList from "./AgentMessageList.svelte";

vi.mock("$lib/components/zero", async () => ({
  ZeroVirtualListTailed: (await import("./CompactionListFixture.svelte")).default,
}));
vi.mock("$lib/components/agents/messages", async () => ({
  AssistantMessage: (await import("./CompactionMessageFixture.svelte")).default,
  UserMessage: (await import("./CompactionMessageFixture.svelte")).default,
  formatDuration: (await import("$lib/components/agents/messages/chainSummary")).formatDuration,
}));
vi.mock("$lib/components/agents/model", async () => {
  const agentRow = await import("$lib/components/agents/model/agentRow");

  return {
    ...agentRow,
    ...(await import("$lib/components/agents/model/compactionRow")),
    ...(await import("$lib/components/agents/model/turnContinuation")),
    toAgentRow: vi.fn(agentRow.toAgentRow),
  };
});
vi.mock("$lib/hooks", () => ({ usePermalinkHash: () => ({ id: null }) }));

const NOW = 2 * PENDING_COMPACTION_VISIBILITY_MAX_MS;

interface CoreFixtureOptions {
  status: "pending" | "done";
  working?: boolean;
  createdAt?: number;
}

const coreFixture = ({
  status,
  working = true,
  createdAt = NOW - PENDING_COMPACTION_VISIBILITY_MAX_MS + 1000,
}: CoreFixtureOptions) => {
  const tailRows: AgentEventRow[] = [
    {
      id: "user-event",
      sortPath: "01",
      localMessage: {
        id: "fixture-user",
        role: "user",
        parts: [{ type: "text", text: "Prepare the next step." }],
      },
    },
    {
      id: "compaction-event",
      sortPath: "02",
      systemEvent: {
        id: "compaction-system",
        kind: "compaction",
        actorId: null,
        createdAt,
        data: status === "pending" ? { status } : { status, summary: "Summary", durationMs: 5400 },
      },
    },
    {
      id: "assistant-event",
      sortPath: "03",
      localMessage: { id: "fixture-assistant", role: "assistant", parts: [] },
    },
  ];

  return {
    conversationId: "fixture-conversation",
    turnPhase: working ? "working" : "idle",
    tail: { tailRows },
  } as unknown as ConversationCore;
};

const precedingMessage = () => screen.getByTestId("fixture-user").closest("[data-permalink-ring]");

beforeEach(() => {
  vi.mocked(toAgentRow).mockClear();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("compaction spacing in AgentMessageList", () => {
  it("expires the visible marker and restores preceding spacing in the same update", async () => {
    render(AgentMessageList, {
      core: coreFixture({ status: "pending" }),
      scroller: null,
      endInset: 0,
    });
    await tick();

    expect(screen.getByText(/^Compacting context/).isConnected).toBe(true);
    expect(precedingMessage()?.classList.contains("pb-2")).toBe(true);
    expect(
      screen
        .getByTestId("fixture-assistant")
        .closest("[data-permalink-ring]")
        ?.classList.contains("pb-12"),
    ).toBe(true);

    await vi.advanceTimersByTimeAsync(999);
    expect(screen.getByText(/^Compacting context/).isConnected).toBe(true);
    expect(precedingMessage()?.classList.contains("pb-2")).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(screen.queryByText(/^Compacting context/)).toBeNull();
    expect(precedingMessage()?.classList.contains("pb-12")).toBe(true);
    expect(precedingMessage()?.classList.contains("pb-2")).toBe(false);
  });

  it.each([
    { status: "pending" as const, working: false },
    { status: "pending" as const, createdAt: NOW - PENDING_COMPACTION_VISIBILITY_MAX_MS },
  ])("preserves ordinary spacing when the marker starts hidden", async (options) => {
    render(AgentMessageList, { core: coreFixture(options), scroller: null, endInset: 0 });
    await tick();

    expect(screen.queryByText(/^Compacting context/)).toBeNull();
    expect(precedingMessage()?.classList.contains("pb-12")).toBe(true);
  });

  it("tightens both sides of completed markers without changing following messages", async () => {
    render(AgentMessageList, {
      core: coreFixture({ status: "done", working: false }),
      scroller: null,
      endInset: 0,
    });
    await tick();

    const marker = screen.getByText("Compacted context. (5s)");

    expect(precedingMessage()?.classList.contains("pb-2")).toBe(true);
    expect(marker.closest(".max-w-3xl")?.classList.contains("pb-2")).toBe(true);
    expect(
      screen
        .getByTestId("fixture-assistant")
        .closest("[data-permalink-ring]")
        ?.classList.contains("pb-12"),
    ).toBe(true);
  });

  it("cancels expiry and duration timers when navigation unmounts the list", async () => {
    render(AgentMessageList, {
      core: coreFixture({ status: "pending" }),
      scroller: null,
      endInset: 0,
    });
    await tick();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    cleanup();
    await tick();

    expect(vi.getTimerCount()).toBe(0);
  });
});

const SPLIT_TURN_ROWS: AgentEventRow[] = [
  {
    id: "split-prompt-event",
    sortPath: "01",
    localMessage: { id: "split-prompt", role: "user", parts: [] },
  },
  {
    id: "split-first-event",
    sortPath: "02",
    localMessage: { id: "split-first", role: "assistant", parts: [] },
  },
  {
    id: "split-compaction-event",
    sortPath: "03",
    systemEvent: {
      id: "split-compaction",
      kind: "compaction",
      actorId: null,
      createdAt: NOW - 1000,
      data: { status: "done", summary: "Summary", durationMs: 5400 },
    },
  },
  {
    id: "split-second-event",
    sortPath: "04",
    localMessage: { id: "split-second", role: "assistant", parts: [] },
  },
];

const splitTurnCore = (rows: readonly AgentEventRow[]) =>
  ({
    conversationId: "fixture-conversation",
    turnPhase: "settled",
    tail: { tailRows: rows },
  }) as unknown as ConversationCore;

const messageRow = (messageId: string) =>
  screen.getByTestId(messageId).closest("[data-permalink-ring]");

describe("replies split by compaction in AgentMessageList", () => {
  it("marks the half before the split as continuing and tightens its spacing", async () => {
    render(AgentMessageList, {
      core: splitTurnCore(SPLIT_TURN_ROWS),
      scroller: null,
      endInset: 0,
    });
    await tick();

    expect(screen.getByTestId("split-first").dataset.continuesBelow).toBe("true");
    expect(screen.getByTestId("split-second").dataset.continuesBelow).toBe("false");
    expect(messageRow("split-first")?.classList.contains("pb-2")).toBe(true);
    expect(messageRow("split-second")?.classList.contains("pb-12")).toBe(true);
    expect(screen.getByText("Compacted context. (5s)").isConnected).toBe(true);
  });

  it("leaves a reply that never continued past the split intact", async () => {
    render(AgentMessageList, {
      core: splitTurnCore(SPLIT_TURN_ROWS.slice(0, 3)),
      scroller: null,
      endInset: 0,
    });
    await tick();

    expect(screen.getByTestId("split-first").dataset.continuesBelow).toBe("false");
  });

  it("never marks a prompt as continuing into the reply that follows it", async () => {
    render(AgentMessageList, {
      core: splitTurnCore(SPLIT_TURN_ROWS),
      scroller: null,
      endInset: 0,
    });
    await tick();

    expect(screen.getByTestId("split-prompt").dataset.continuesBelow).toBe("false");
    expect(messageRow("split-prompt")?.classList.contains("pb-12")).toBe(true);
  });
});

const persistedAssistant = (): AgentEventRow => ({
  id: "persisted-event",
  sortPath: "01",
  assistantMessage: {
    id: "persisted-message",
    createdAt: NOW,
    message: {
      id: "persisted-message",
      role: "assistant",
      parts: [{ type: "reasoning", text: "Historical thought.", state: "streaming" }],
    } satisfies AgentUIMessage,
    reactions: [{ id: "reaction", emoji: "👍" }],
    attachments: [{ id: "attachment", position: 0 }],
  },
});

const streamEvent = (message: AgentUIMessage): AgentEventRow => ({
  id: "stream-event",
  sortPath: "02",
  localMessage: message,
});

const rowsCore = (tailRows: readonly AgentEventRow[]) =>
  ({
    conversationId: "fixture-conversation",
    turnPhase: "working",
    tail: { tailRows },
  }) as unknown as ConversationCore;

const conversionsFor = (eventId: string) =>
  vi
    .mocked(toAgentRow)
    .mock.calls.flatMap(([event], index) =>
      event.id === eventId ? [vi.mocked(toAgentRow).mock.results[index]?.value] : [],
    );

describe("AgentMessageList row dependencies", () => {
  it("does not reconvert historical rows when another message streams", async () => {
    const historical = persistedAssistant();
    const stream: AgentUIMessage = { id: "live-message", role: "assistant", parts: [] };
    const view = render(AgentMessageList, {
      core: rowsCore([historical, streamEvent(stream)]),
      scroller: null,
      endInset: 0,
    });

    for (const text of ["First delta.", "First delta. Second delta.", "Final streamed text."]) {
      const message: AgentUIMessage = { ...stream, parts: [{ type: "text", text }] };

      await view.rerender({ core: rowsCore([historical, streamEvent(message)]) });

      expect(conversionsFor(historical.id)).toHaveLength(1);
      expect(conversionsFor("stream-event").at(-1)?.message).toBe(message);
    }

    expect(conversionsFor("stream-event")).toHaveLength(4);
    expect(conversionsFor(historical.id)[0]?.message.parts).toEqual([
      { type: "reasoning", text: "Historical thought.", state: "done" },
    ]);
  });

  it("updates matching overrides and restores persisted content when they leave", async () => {
    const historical = persistedAssistant();
    const view = render(AgentMessageList, {
      core: rowsCore([historical]),
      scroller: null,
      endInset: 0,
    });

    for (const text of ["First live thought.", "The complete live thought."]) {
      const message: AgentUIMessage = {
        id: "persisted-message",
        role: "assistant",
        parts: [{ type: "reasoning", text, state: "streaming" }],
      };

      await view.rerender({ core: rowsCore([historical, streamEvent(message)]) });

      const row = conversionsFor(historical.id).at(-1);

      expect(row?.source).toBe("chat");
      expect(row?.message).toBe(message);
      expect(row?.meta?.reactions).toBe(historical.assistantMessage?.reactions);
      expect(row?.meta?.attachments).toBe(historical.assistantMessage?.attachments);
    }

    await view.rerender({ core: rowsCore([historical]) });

    expect(conversionsFor(historical.id)).toHaveLength(4);
    expect(conversionsFor(historical.id).at(-1)?.source).toBe("zero");
    expect(conversionsFor(historical.id).at(-1)?.message.parts).toEqual([
      { type: "reasoning", text: "Historical thought.", state: "done" },
    ]);
  });

  it("reconverts a replacement Zero event with the same ID", async () => {
    const original: AgentEventRow = {
      id: "user-event",
      sortPath: "01",
      userMessage: { id: "user-message", createdAt: NOW, content: { type: "doc", content: [] } },
    };
    const view = render(AgentMessageList, {
      core: rowsCore([original]),
      scroller: null,
      endInset: 0,
    });
    const content = { type: "doc", content: [{ type: "paragraph" }] };
    const replacement: AgentEventRow = {
      ...original,
      userMessage: {
        id: "user-message",
        createdAt: NOW,
        content,
        author: { id: "member", user: { firstName: "New", lastName: "Name" } },
        reactions: [{ id: "reaction", emoji: "👍" }],
        attachments: [{ id: "attachment", position: 0 }],
      },
    };

    await view.rerender({ core: rowsCore([replacement]) });

    const row = conversionsFor(original.id).at(-1);

    expect(conversionsFor(original.id)).toHaveLength(2);
    expect(row?.message.parts).toEqual([{ type: "data-userContent", data: content }]);
    expect(row?.meta?.author).toMatchObject({
      memberId: "member",
      firstName: "New",
      lastName: "Name",
    });
    expect(row?.meta?.reactions).toBe(replacement.userMessage?.reactions);
    expect(row?.meta?.attachments).toBe(replacement.userMessage?.attachments);
  });

  it("tracks synchronized message and metadata changes within a live Zero row", async () => {
    const event = $state(persistedAssistant());
    const record = event.assistantMessage;

    expect(record).toBeDefined();
    if (!record) throw new Error("Missing assistant fixture");

    render(AgentMessageList, { core: rowsCore([event]), scroller: null, endInset: 0 });
    await tick();

    flushSync(() => {
      record.message = {
        id: "persisted-message",
        role: "assistant",
        parts: [{ type: "text", text: "Synchronized completion.", state: "done" }],
      } satisfies AgentUIMessage;
      record.reactions = [{ id: "new-reaction", emoji: "🎉" }];
      record.attachments = [{ id: "new-attachment", position: 0 }];
    });

    const row = conversionsFor(event.id).at(-1);

    expect(conversionsFor(event.id)).toHaveLength(2);
    expect(row?.message).toBe(record.message);
    expect(row?.meta?.reactions).toBe(record.reactions);
    expect(row?.meta?.attachments).toBe(record.attachments);
  });
});
