import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatStatus } from "ai";
import type { PersistedTurn } from "$lib/components/agents/live";
import type { AgentEventRow, AssistantMessageRow } from "$lib/components/agents/model";
import { Array } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveTurns } from "$lib/components/agents/live";
import { agentEventKey, getSendRevealDelayMs } from "$lib/components/agents/model";
import { ConversationTurns } from "./conversationTurns.svelte";

vi.mock("$lib/hooks/useWorkingLine.svelte", () => ({
  useWorkingLine: (options: () => { messageId: string; createdAt?: number }) => ({
    lineFor: (chainOrdinal: number) => ({
      id: `${options().messageId}:${chainOrdinal}:${options().createdAt}`,
    }),
  }),
}));

vi.mock("$lib/components/agents/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/agents/model")>()),
  getSendRevealDelayMs: vi.fn(),
}));

interface TurnsState {
  conversationId: string | undefined;
  rootEvents: readonly AgentEventRow[];
  live: LiveTurns | undefined;
  chatStatus: ChatStatus;
  turnSettled: boolean;
  isCompactionPending: boolean;
  pendingMessages: readonly AgentUIMessage[];
}

const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.mocked(getSendRevealDelayMs).mockReset();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();

  vi.useRealTimers();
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

const mountTurns = (initial: Partial<TurnsState> = {}) => {
  let state = $state.raw<TurnsState>({
    conversationId: "conversation1",
    rootEvents: [],
    live: undefined,
    chatStatus: "ready",
    turnSettled: true,
    isCompactionPending: false,
    pendingMessages: [],
    ...initial,
  });
  const turns = inRoot(
    () =>
      new ConversationTurns({
        conversationId: () => state.conversationId,
        rootEvents: () => state.rootEvents,
        live: () => state.live,
        chatStatus: () => state.chatStatus,
        turnSettled: () => state.turnSettled,
        isCompactionPending: () => state.isCompactionPending,
        pendingMessages: () => state.pendingMessages,
      }),
  );

  cleanups.push(() => turns.dispose());

  return {
    turns,
    update: (next: Partial<TurnsState>) => {
      state = { ...state, ...next };
      flushSync();
    },
  };
};

const userEvent = (id: string, sortPath: string): AgentEventRow => ({
  id: `${id}event`,
  sortPath,
  parentId: null,
  userMessage: { id, content: { type: "doc" }, createdAt: 1 },
});

const assistantEvent = (
  id: string,
  sortPath: string,
  fields: Partial<AssistantMessageRow> = {},
): AgentEventRow => ({
  id: `${id}event`,
  sortPath,
  parentId: null,
  assistantMessage: {
    id,
    message: { id, role: "assistant", parts: [] },
    createdAt: 1,
    persistedSteps: 0,
    transcriptSummary: { pendingClientTools: [], lastSegment: null, citations: [] },
    ...fields,
  },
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

const timed = (id: string, startedAt?: number) => ({
  id,
  role: "assistant",
  parts: [],
  metadata: startedAt === undefined ? {} : { timing: { startedAt, steps: [] } },
});

const persistedFromStart = (event: AgentEventRow): PersistedTurn => ({
  parentEvent: { id: event.id, sortPath: event.sortPath },
  persistedSteps: 0,
  persistedParts: 0,
  lastSegment: null,
  chainCount: 0,
  fileChangeFingerprints: [],
});

const liveReply = (messageId: string, parts: unknown[]): AgentUIMessage =>
  ({ id: messageId, role: "assistant", parts }) as AgentUIMessage;

const pendingPrompt = (id: string): AgentUIMessage => ({
  id,
  role: "user",
  parts: [{ type: "data-userContent", data: { type: "doc", content: [] } }],
});

const PENDING_QUESTION = {
  type: "tool-multiChoice",
  toolCallId: "question1",
  state: "input-available",
  input: { question: "Which one?", options: [{ label: "This" }, { label: "That" }] },
};

describe("ConversationTurns latest messages", () => {
  it("finds the newest user and assistant messages whatever order the roots arrive in", () => {
    const { turns } = mountTurns({
      rootEvents: [
        assistantEvent("assistant2", "04"),
        userEvent("user2", "03"),
        assistantEvent("assistant1", "02"),
        userEvent("user1", "01"),
      ],
    });

    expect(turns.lastUserMessageId).toBe("user2");
    expect(turns.lastAssistantMessageId).toBe("assistant2");
    expect(turns.isAwaitingUser).toBe(false);
  });

  it("waits on the user while the latest reply holds a pending client tool", () => {
    const pending = assistantEvent("assistant1", "02", {
      transcriptSummary: {
        pendingClientTools: [{ toolCallId: "question1", type: "tool-multiChoice", input: {} }],
        lastSegment: null,
      },
    });
    const { turns, update } = mountTurns({ rootEvents: [userEvent("user1", "01"), pending] });

    expect(turns.isAwaitingUser).toBe(true);

    update({ rootEvents: [userEvent("user1", "01"), pending, userEvent("user2", "03")] });

    expect(turns.isAwaitingUser).toBe(false);
  });

  it("waits on the user for a pending client tool that has only streamed so far", () => {
    const reply = assistantEvent("assistant1", "02");
    const live = new LiveTurns("conversation1");

    live.setPersisted("assistant1", persistedFromStart(reply));
    live.flush([liveReply("assistant1", [{ type: "step-start" }])]);

    const { turns } = mountTurns({ rootEvents: [userEvent("user1", "01"), reply], live });

    expect(turns.isAwaitingUser).toBe(false);

    live.flush([liveReply("assistant1", [{ type: "step-start" }, PENDING_QUESTION])]);
    flushSync();

    expect(turns.isAwaitingUser).toBe(true);
  });
});

describe("ConversationTurns tail rows", () => {
  it("serves the latest reply's live rows with a stable identity", () => {
    const reply = assistantEvent("assistant1", "02");
    const live = new LiveTurns("conversation1");
    const message = liveReply("assistant1", [
      { type: "step-start" },
      { type: "text", state: "streaming", text: "Hello" },
    ]);

    live.setPersisted("assistant1", persistedFromStart(reply));
    live.flush([message]);

    const { turns, update } = mountTurns({ rootEvents: [userEvent("user1", "01"), reply], live });
    const rows = turns.tailRows;

    expect(rows.map(({ key }) => key)).toEqual(["assistant1:0", "assistant1:1"]);

    live.flush([message]);
    update({ rootEvents: [userEvent("user1", "01"), reply, compactionEvent("03")] });

    expect(turns.tailRows).toBe(rows);
  });

  it("holds the tail through a resumed stream that empties and replays the reply", () => {
    const reply = assistantEvent("assistant1", "02");
    const live = new LiveTurns("conversation1");
    const streamed = { type: "text", state: "streaming", text: "Hello world" };

    live.setPersisted("assistant1", persistedFromStart(reply));
    live.flush([liveReply("assistant1", [{ type: "step-start" }, streamed])]);

    const { turns } = mountTurns({ rootEvents: [userEvent("user1", "01"), reply], live });
    const rows = turns.tailRows;
    const textOf = () => (rows[1]?.assistantSegment.part as { text?: string } | null)?.text;

    live.flush([liveReply("assistant1", [])]);
    flushSync();

    expect(turns.tailRows).toBe(rows);
    expect(textOf()).toBe("Hello world");

    live.flush([
      liveReply("assistant1", [
        { type: "step-start" },
        { type: "text", state: "streaming", text: "Hel" },
      ]),
    ]);
    flushSync();

    expect(turns.tailRows).toBe(rows);
    expect(textOf()).toBe("Hello world");
  });

  it("keeps one empty tail without a live stream", () => {
    const { turns, update } = mountTurns({ rootEvents: [userEvent("user1", "01")] });
    const empty = turns.tailRows;

    update({ rootEvents: [userEvent("user1", "01"), assistantEvent("assistant1", "02")] });

    expect(turns.tailRows).toHaveLength(0);
    expect(turns.tailRows).toBe(empty);
  });
});

describe("ConversationTurns pending sends", () => {
  it("adds a failed send after everything loaded until Zero holds its row", () => {
    const failed = pendingPrompt("user2");
    const roots = [
      userEvent("user1", "01JAAAAAAAAAAAAAAAAAAAAAAA"),
      assistantEvent("assistant1", "01JAAAAAAAAAAAAAAAAAAAAAAB"),
    ];
    const { turns, update } = mountTurns({ rootEvents: roots, pendingMessages: [failed] });
    const rows = turns.listTailRows;
    const [row] = rows;

    expect(rows).toHaveLength(1);
    expect(row?.localMessage).toBe(failed);
    expect(row === undefined ? undefined : agentEventKey(row)).toBe("user2");
    expect((row?.sortPath ?? "") > (roots[1]?.sortPath ?? "")).toBe(true);
    expect(turns.tailRows).toHaveLength(0);

    update({ rootEvents: [...roots, compactionEvent("01JAAAAAAAAAAAAAAAAAAAAAAC")] });

    expect(turns.listTailRows).toBe(rows);

    update({
      rootEvents: [...roots, userEvent("user2", "01JAAAAAAAAAAAAAAAAAAAAAAD")],
    });

    expect(turns.listTailRows).toHaveLength(0);
  });

  it("forgets a send's sort path once it leaves the pending sends", () => {
    const failed = pendingPrompt("user2");
    const { turns, update } = mountTurns({
      rootEvents: [userEvent("user1", "01JAAAAAAAAAAAAAAAAAAAAAAA")],
      pendingMessages: [failed],
    });
    const [first] = turns.listTailRows;

    update({ pendingMessages: [] });

    expect(turns.listTailRows).toHaveLength(0);

    update({ pendingMessages: [failed] });

    const [second] = turns.listTailRows;

    expect(second?.localMessage).toBe(failed);
    expect(second).not.toBe(first);
  });

  it("sorts a pending send after the latest turn even when the local clock lags", () => {
    const latest = "7ZZZZZZZZZZZZZZZZZZZZZZZZZ";
    const { turns } = mountTurns({
      rootEvents: [assistantEvent("assistant1", latest)],
      pendingMessages: [pendingPrompt("user2")],
    });
    const [row] = turns.listTailRows;

    expect(row?.sortPath.startsWith(`${latest}~`)).toBe(true);
    expect([`${latest}01JAAAAAAAAAAAAAAAAAAAAAAA`, row?.sortPath].sort().at(-1)).toBe(
      row?.sortPath,
    );
  });

  it("appends pending sends after the latest reply's live rows", () => {
    const reply = assistantEvent("assistant1", "02");
    const live = new LiveTurns("conversation1");

    live.setPersisted("assistant1", persistedFromStart(reply));
    live.flush([liveReply("assistant1", [{ type: "step-start" }])]);

    const { turns } = mountTurns({
      rootEvents: [userEvent("user1", "01"), reply],
      live,
      pendingMessages: [pendingPrompt("user2")],
    });

    expect(turns.listTailRows.map((row) => agentEventKey(row))).toEqual(["assistant1:0", "user2"]);
  });
});

describe("ConversationTurns views", () => {
  it("caches one view per message and drops them when the conversation changes", () => {
    const { turns, update } = mountTurns({ rootEvents: [assistantEvent("assistant1", "01")] });
    const view = turns.view("assistant1");

    expect(turns.view("assistant1")).toBe(view);
    expect(turns.view("assistant2")).not.toBe(view);

    update({ conversationId: "conversation2" });

    expect(turns.view("assistant1")).not.toBe(view);
  });

  it("derives turn activity from the latest message and the turn phase", () => {
    const { turns, update } = mountTurns({
      rootEvents: [assistantEvent("assistant1", "01"), assistantEvent("assistant2", "02")],
      turnSettled: false,
      chatStatus: "streaming",
    });
    const earlier = turns.view("assistant1");
    const latest = turns.view("assistant2");

    expect(earlier).toMatchObject({ isLatest: false, turnActive: false, settled: true });
    expect(latest).toMatchObject({
      isLatest: true,
      turnActive: true,
      chainsActive: true,
      settled: false,
      streaming: true,
    });

    update({ isCompactionPending: true, chatStatus: "submitted" });

    expect(latest).toMatchObject({ chainsActive: false, streaming: false });

    update({ turnSettled: true });

    expect(latest).toMatchObject({ turnActive: false, settled: true });
  });

  it("marks the half of a reply that continues past a compaction", () => {
    const { turns } = mountTurns({
      rootEvents: [
        userEvent("user1", "01"),
        assistantEvent("assistant1", "02"),
        compactionEvent("03"),
        assistantEvent("assistant2", "04"),
      ],
    });

    expect(turns.view("assistant1").continuesBelow).toBe(true);
    expect(turns.view("assistant2").continuesBelow).toBe(false);
  });

  it("reads the summary, citations and attachments of its message", () => {
    const source = { hostname: "example.com", url: "https://example.com/a", title: "A" };
    const attachments = [{ id: "attachment1", position: 0 }];
    const { turns } = mountTurns({
      rootEvents: [
        assistantEvent("assistant1", "01", {
          transcriptSummary: { pendingClientTools: [], lastSegment: null, citations: [source] },
          attachments,
        }),
      ],
    });
    const view = turns.view("assistant1");

    expect(view.summary?.citations).toEqual([source]);
    expect([...view.citations]).toEqual([[source.url, source]]);
    expect(view.attachments).toEqual(attachments);
    expect(view.line(2)).toEqual({ id: "assistant1:2:1" });
  });

  it("keeps a turn's working line once its message leaves the root window", () => {
    const reply = assistantEvent("assistant1", "02", { createdAt: 1000 });
    const rowMessage = reply.assistantMessage;
    const { turns, update } = mountTurns({ rootEvents: [userEvent("user1", "01"), reply] });
    const view = turns.view("assistant1", rowMessage);
    const inWindow = view.line(0);

    update({ rootEvents: [userEvent("user3", "05"), assistantEvent("assistant3", "06")] });

    expect(view.message).toBeUndefined();
    expect(turns.view("assistant1", rowMessage).line(0)).toEqual(inWindow);
    expect(inWindow).toEqual({ id: "assistant1:0:1000" });
  });

  it("seeds a turn first seen beyond the root window from its row's message", () => {
    const rowMessage = assistantEvent("assistant1", "02", { createdAt: 1000 }).assistantMessage;
    const { turns } = mountTurns({ rootEvents: [assistantEvent("assistant3", "06")] });

    expect(turns.view("assistant1", rowMessage).line(1)).toEqual({ id: "assistant1:1:1000" });
    expect(turns.view("assistant1").line(1)).toEqual({ id: "assistant1:1:1000" });
  });

  it("evicts views it has not served recently but keeps the latest reply's", () => {
    const replies = Array.makeBy(50, (index) =>
      assistantEvent(`assistant${index}`, String(index).padStart(3, "0")),
    );
    const { turns } = mountTurns({ rootEvents: replies });
    const latest = turns.view("assistant49");
    const oldest = turns.view("assistant0");
    const second = turns.view("assistant1");

    for (const index of Array.range(2, 30)) turns.view(`assistant${index}`);

    turns.view("assistant0");

    for (const index of Array.range(31, 48)) turns.view(`assistant${index}`);

    expect(turns.view("assistant49")).toBe(latest);
    expect(turns.view("assistant0")).toBe(oldest);
    expect(turns.view("assistant1")).not.toBe(second);
  });

  it("merges the live reply's citations and inline attachments over its summary", () => {
    const persistedSource = { hostname: "example.com", url: "https://example.com/a", title: "A" };
    const reply = assistantEvent("assistant1", "02", {
      transcriptSummary: {
        pendingClientTools: [],
        lastSegment: null,
        citations: [persistedSource],
        inlineAttachmentIds: ["file1"],
      },
    });
    const live = new LiveTurns("conversation1");

    live.setPersisted("assistant1", persistedFromStart(reply));
    live.flush([
      liveReply("assistant1", [
        { type: "step-start" },
        {
          type: "tool-ExecuteConnectorTools",
          toolCallId: "search1",
          state: "output-available",
          input: { tools: [{ tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "b" } }] },
          output: {
            data: {
              results: [
                {
                  index: 0,
                  response: {
                    data: { results: [{ url: "https://news.example.org/b", title: "B" }] },
                  },
                },
              ],
            },
          },
        },
        {
          type: "text",
          state: "streaming",
          text: 'See the report <FileDownload attachmentId="file2" />',
        },
      ]),
    ]);

    const { turns } = mountTurns({ rootEvents: [userEvent("user1", "01"), reply], live });
    const view = turns.view("assistant1");

    expect([...view.citations.keys()]).toEqual([
      "https://example.com/a",
      "https://news.example.org/b",
    ]);
    expect([...view.inlineAttachmentIds]).toEqual(["file1", "file2"]);
  });

  it("asks for the send reveal delay once and releases the reveal when it elapses", () => {
    vi.useFakeTimers();
    vi.mocked(getSendRevealDelayMs).mockReturnValue(2000);

    const { turns } = mountTurns({ rootEvents: [assistantEvent("assistant1", "01")] });
    const view = turns.view("assistant1");

    flushSync();

    expect(view.revealPending).toBe(true);
    expect(turns.view("assistant1").revealPending).toBe(true);

    vi.advanceTimersByTime(1999);

    expect(view.revealPending).toBe(true);

    vi.advanceTimersByTime(1);

    expect(view.revealPending).toBe(false);
    expect(vi.mocked(getSendRevealDelayMs)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getSendRevealDelayMs)).toHaveBeenCalledWith("assistant1");
  });

  it("leaves a turn that was not sent from this tab revealed", () => {
    vi.mocked(getSendRevealDelayMs).mockImplementation((messageId) =>
      messageId === "assistant2" ? 0 : undefined,
    );

    const { turns } = mountTurns({
      rootEvents: [assistantEvent("assistant1", "01"), assistantEvent("assistant2", "02")],
    });

    flushSync();

    expect(turns.view("assistant1").revealPending).toBe(false);
    expect(turns.view("assistant2").revealPending).toBe(false);
  });

  it("latches the turn start once the message carries one", () => {
    const { turns, update } = mountTurns({
      rootEvents: [assistantEvent("assistant1", "01", { message: timed("assistant1") })],
    });
    const view = turns.view("assistant1");

    expect(view.startedAt).toBeUndefined();

    update({
      rootEvents: [assistantEvent("assistant1", "01", { message: timed("assistant1", 1000) })],
    });

    expect(view.startedAt).toBe(1000);
    expect(view.timing?.startedAt).toBe(1000);

    update({
      rootEvents: [assistantEvent("assistant1", "01", { message: timed("assistant1") })],
    });

    expect(view.timing).toBeUndefined();
    expect(view.startedAt).toBe(1000);

    update({
      rootEvents: [assistantEvent("assistant1", "01", { message: timed("assistant1", 2000) })],
    });

    expect(view.startedAt).toBe(2000);
  });
});
