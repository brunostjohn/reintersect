import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { AgentChat, LiveItem, LiveSegmentRow } from "$lib/components/agents/live";
import type { ConversationTurns } from "$lib/components/agents/turns";
import { toolInvocation } from "@reintersect/database/agentFixtures";
import { flushSync } from "svelte";
import { assert, describe, expect, it, vi } from "vitest";
import { useClientTools } from "./useClientTools.svelte";

const MESSAGE_ID = "assistant-1";
const TOOL_CALL_ID = "ask-1";

const QUESTION = {
  questions: [
    {
      title: "Which inbox?",
      replies: [
        { reply: "Personal", replySubtitle: "Your own mail" },
        { reply: "Work", replySubtitle: "The shared account" },
      ],
    },
  ],
};

const pendingPart = {
  type: "tool-multiChoice" as const,
  ...toolInvocation({
    state: "input-available",
    toolCallId: TOOL_CALL_ID,
    input: QUESTION,
    output: { answers: [] },
    errorText: "",
  }),
} as unknown as AgentUIMessage["parts"][number];

const chosenReply = {
  answers: [{ question: "Which inbox?", selected: "reply", reply: "Work" }],
};

const declined = {
  answers: [{ question: "Which inbox?", selected: "skipped" }],
};

const summaryWith = (
  pendingClientTools: TranscriptSummary["pendingClientTools"],
  lastSegment: TranscriptSummary["lastSegment"] = null,
) => ({ pendingClientTools, lastSegment, chainCount: 1 }) as unknown as TranscriptSummary;

const PERSISTED_QUESTION = summaryWith([
  { toolCallId: TOOL_CALL_ID, type: "tool-multiChoice", input: QUESTION },
]);

const OPEN_CHAIN = {
  anchor: 0,
  kind: "chain",
  complete: false,
  firstStepIndex: 0,
  lastStepIndex: 0,
  summary: { chainOrdinal: 0 },
} as const;

const liveItem = (part: LiveItem["part"]) =>
  ({ key: `${MESSAGE_ID}:1`, partIndex: 1, stepIndex: 1, hidden: false, part }) as LiveItem;

const liveChainRow = (anchor: number) =>
  ({ assistantSegment: { kind: "chain", anchor } }) as unknown as LiveSegmentRow;

interface TurnsOptions {
  summary?: TranscriptSummary;
  itemsByAnchor?: ReadonlyMap<number, readonly LiveItem[]>;
  tailRows?: readonly LiveSegmentRow[];
  isAwaitingUser?: boolean;
}

const makeTurns = ({
  summary,
  itemsByAnchor = new Map(),
  tailRows = [],
  isAwaitingUser = true,
}: TurnsOptions) => {
  const view = vi.fn(() => ({
    summary,
    liveItems: (anchor: number) => itemsByAnchor.get(anchor) ?? [],
  }));

  return {
    view,
    turns: {
      lastAssistantMessageId: MESSAGE_ID,
      isAwaitingUser,
      tailRows,
      view,
    } as unknown as ConversationTurns,
  };
};

const makeChat = (messages: AgentUIMessage[] = []) => ({
  messages,
  status: "ready",
  addToolOutput: vi.fn(async () => {}),
  sendMessage: vi.fn(async () => {}),
});

interface StateOptions {
  chat?: ReturnType<typeof makeChat>;
  turns: ConversationTurns;
  isGenerating?: boolean;
}

const createState = ({ chat = makeChat(), turns, isGenerating = false }: StateOptions) => {
  const inputs = $state({ isGenerating });
  const holder: { state?: ReturnType<typeof useClientTools> } = {};

  const cleanup = $effect.root(() => {
    holder.state = useClientTools(() => ({
      chat: chat as unknown as AgentChat,
      turns,
      isGenerating: inputs.isGenerating,
    }));
  });

  const { state } = holder;
  assert(state);

  return { chat, cleanup, inputs, state };
};

const createPending = (options: StateOptions) => {
  const created = createState(options);
  const { pending } = created.state;

  assert(pending);

  return { ...created, pending };
};

describe("useClientTools", () => {
  it("answers a persisted question with a client tool result the server can persist", async () => {
    const { turns } = makeTurns({ summary: PERSISTED_QUESTION });
    const { chat, cleanup, pending } = createPending({ turns });

    expect(pending).toMatchObject({
      toolName: "multiChoice",
      toolCallId: TOOL_CALL_ID,
      messageId: MESSAGE_ID,
      input: QUESTION,
    });

    await pending.submit(chosenReply as never);

    expect(chat.messages).toStrictEqual([
      {
        id: MESSAGE_ID,
        role: "assistant",
        parts: [
          {
            type: "tool-multiChoice",
            toolCallId: TOOL_CALL_ID,
            state: "input-available",
            input: QUESTION,
          },
        ],
      },
    ]);
    expect(chat.addToolOutput).toHaveBeenCalledWith({
      tool: "multiChoice",
      toolCallId: TOOL_CALL_ID,
      output: chosenReply,
    });
    expect(chat.sendMessage).toHaveBeenCalledWith(undefined, {
      body: {
        clientToolResult: {
          messageId: MESSAGE_ID,
          toolCallId: TOOL_CALL_ID,
          toolName: "multiChoice",
          output: chosenReply,
        },
      },
    });

    cleanup();
  });

  it("offers nothing to resolve while the generation that asked still holds the conversation", () => {
    const { turns } = makeTurns({ summary: PERSISTED_QUESTION });
    const { cleanup, state } = createState({ turns, isGenerating: true });

    expect(state.pending).toBeUndefined();
    expect(state.promptBlocked).toBe(false);

    cleanup();
  });

  it("defers inspecting the latest turn until generation finishes", () => {
    const { turns, view } = makeTurns({ summary: PERSISTED_QUESTION });
    const { cleanup, inputs, state } = createState({ turns, isGenerating: true });

    expect(state.pending).toBeUndefined();
    expect(state.promptBlocked).toBe(false);
    expect(state.promptBlockedBy).toBeUndefined();
    expect(view).not.toHaveBeenCalled();
    inputs.isGenerating = false;
    flushSync();
    expect(state.pending?.toolCallId).toBe(TOOL_CALL_ID);
    expect(state.promptBlocked).toBe(true);
    expect(state.promptBlockedBy).toBe("multiChoice");
    expect(view).toHaveBeenCalledWith(MESSAGE_ID);

    cleanup();
  });

  it("finds a live question in the open chain before it is persisted", () => {
    const { turns } = makeTurns({
      summary: summaryWith([], OPEN_CHAIN),
      itemsByAnchor: new Map([[0, [liveItem(pendingPart)]]]),
    });
    const { cleanup, state } = createState({ turns });

    expect(state.pending).toMatchObject({ toolCallId: TOOL_CALL_ID, messageId: MESSAGE_ID });
    expect(state.promptBlockedBy).toBe("multiChoice");

    cleanup();
  });

  it("finds a live question in a live chain row", () => {
    const { turns } = makeTurns({
      summary: summaryWith([]),
      tailRows: [liveChainRow(3)],
      itemsByAnchor: new Map([[3, [liveItem(pendingPart)]]]),
    });
    const { cleanup, state } = createState({ turns });

    expect(state.pending?.toolCallId).toBe(TOOL_CALL_ID);

    cleanup();
  });

  it("seeds the chat with a plain copy of a reactive live part behind its skeletons", async () => {
    const reactivePart = $state(structuredClone(pendingPart));
    const { turns } = makeTurns({
      summary: summaryWith([], OPEN_CHAIN),
      itemsByAnchor: new Map([[0, [liveItem(reactivePart)]]]),
    });
    const skeletons: AgentUIMessage[] = [
      { id: "user-1", role: "user", parts: [] },
      { id: MESSAGE_ID, role: "assistant", parts: [] },
    ];
    const { chat, cleanup, pending } = createPending({ turns, chat: makeChat(skeletons) });

    await pending.skip(declined as never);

    expect(chat.messages.map(({ id }) => id)).toStrictEqual(["user-1", MESSAGE_ID]);
    expect(chat.messages[1]?.parts[0]).not.toBe(reactivePart);
    expect(() => structuredClone(chat.messages)).not.toThrow();
    expect(chat.addToolOutput).toHaveBeenCalledOnce();

    cleanup();
  });

  it("answers against the streamed message when the chat already holds the call", async () => {
    const streamed: AgentUIMessage = { id: MESSAGE_ID, role: "assistant", parts: [pendingPart] };
    const { turns } = makeTurns({ summary: PERSISTED_QUESTION });
    const { chat, cleanup, pending } = createPending({ turns, chat: makeChat([streamed]) });

    await pending.skip(declined as never);

    expect(chat.messages).toStrictEqual([streamed]);
    expect(chat.messages[0]).toBe(streamed);

    cleanup();
  });

  it("releases the asker once another participant answers the question", () => {
    const { turns, view } = makeTurns({ summary: summaryWith([]), isAwaitingUser: false });
    const { cleanup, state } = createState({ turns });

    expect(state.pending).toBeUndefined();
    expect(state.promptBlocked).toBe(false);
    expect(view).not.toHaveBeenCalled();

    cleanup();
  });

  it("offers nothing when the turn awaits the user but neither source holds the question", () => {
    const { turns } = makeTurns({ summary: summaryWith([]) });
    const { cleanup, state } = createState({ turns });

    expect(state.pending).toBeUndefined();
    expect(state.promptBlocked).toBe(false);

    cleanup();
  });

  it("keeps a dismissal local until the user sends something", async () => {
    const { turns } = makeTurns({ summary: PERSISTED_QUESTION });
    const { chat, cleanup, pending, state } = createPending({ turns });

    await pending.skip(declined as never);
    state.dismiss();

    expect(chat.addToolOutput).toHaveBeenCalledTimes(1);
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(state.promptBlocked).toBe(false);

    cleanup();
  });
});
