import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { toolInvocation } from "@reintersect/database/agentFixtures";
import { flushSync } from "svelte";
import { assert, describe, expect, it, vi } from "vitest";
import { useClientTools } from "./useClientTools.svelte";

const MESSAGE_ID = "assistant-1";
const TOOL_CALL_ID = "ask-1";

const pendingQuestion = {
  id: MESSAGE_ID,
  role: "assistant",
  parts: [
    {
      type: "tool-multiChoice" as const,
      ...toolInvocation({
        state: "input-available",
        toolCallId: TOOL_CALL_ID,
        input: {
          questions: [
            {
              title: "Which inbox?",
              replies: [
                { reply: "Personal", replySubtitle: "Your own mail" },
                { reply: "Work", replySubtitle: "The shared account" },
              ],
            },
          ],
        },
        output: { answers: [] },
        errorText: "",
      }),
    },
  ],
} as unknown as AgentUIMessage;

const chosenReply = {
  answers: [{ question: "Which inbox?", selected: "reply", reply: "Work" }],
};

const declined = {
  answers: [{ question: "Which inbox?", selected: "skipped" }],
};

const askerCopy = {
  ...pendingQuestion,
  parts: [{ type: "step-start", startedAt: 1000 }, ...pendingQuestion.parts],
} as unknown as AgentUIMessage;

const answeredElsewhere = {
  ...pendingQuestion,
  parts: pendingQuestion.parts.map((part) => ({
    ...part,
    state: "output-available",
    output: declined,
  })),
} as unknown as AgentUIMessage;

const makeChat = (messages: AgentUIMessage[] = [pendingQuestion]) => ({
  messages,
  status: "ready",
  addToolOutput: vi.fn(async () => {}),
  sendMessage: vi.fn(async () => {}),
});

interface StateOptions {
  chat: ReturnType<typeof makeChat>;
  messagesFromZero?: AgentUIMessage[];
  isGenerating?: boolean;
}

const createState = ({
  chat,
  messagesFromZero = [pendingQuestion],
  isGenerating = false,
}: StateOptions) => {
  const inputs = $state({ isGenerating });
  const holder: { state?: ReturnType<typeof useClientTools> } = {};

  const cleanup = $effect.root(() => {
    holder.state = useClientTools(() => ({
      chat: chat as unknown as Chat<AgentUIMessage>,
      messagesFromZero,
      isGenerating: inputs.isGenerating,
    }));
  });

  const { state } = holder;
  if (!state) throw new Error("Expected client tool state");

  return { cleanup, inputs, state };
};

const createPending = (chat: ReturnType<typeof makeChat>) => {
  const { cleanup, state } = createState({ chat });
  const { pending } = state;

  if (!pending) throw new Error("Expected a pending client tool");

  return { cleanup, pending };
};

describe("useClientTools", () => {
  it("sends the answer as a client tool result so the server can persist it", async () => {
    const chat = makeChat();
    const { cleanup, pending } = createPending(chat);

    await pending.submit(chosenReply as never);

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
    const { cleanup, state } = createState({ chat: makeChat(), isGenerating: true });

    expect(state.pending).toBeUndefined();
    expect(state.promptBlocked).toBe(false);

    cleanup();
  });

  it("defers inspecting chat and synced parts until generation finishes", () => {
    const readParts = vi.fn(() => pendingQuestion.parts);
    const message = Object.defineProperty({ ...pendingQuestion }, "parts", { get: readParts });
    const { cleanup, inputs, state } = createState({
      chat: makeChat([message]),
      messagesFromZero: [message],
      isGenerating: true,
    });

    expect(state.pending).toBeUndefined();
    expect(state.promptBlocked).toBe(false);
    expect(state.promptBlockedBy).toBeUndefined();
    expect(readParts).not.toHaveBeenCalled();
    inputs.isGenerating = false;
    flushSync();
    expect(state.pending?.toolCallId).toBe(TOOL_CALL_ID);
    expect(state.promptBlocked).toBe(true);
    expect(state.promptBlockedBy).toBe("multiChoice");
    expect(readParts).toHaveBeenCalled();

    cleanup();
  });

  it("seeds missing client-tool history once without cloning the resulting snapshot again", async () => {
    const clone = vi.spyOn(globalThis, "structuredClone");
    const chat = makeChat([]);
    const { cleanup, pending } = createPending(chat);

    try {
      await pending.skip(declined as never);
      expect(clone.mock.calls.filter(([value]) => Array.isArray(value))).toHaveLength(0);
      expect(chat.messages[0]).not.toBe(pendingQuestion);
      expect(chat.messages[0]?.parts).not.toBe(pendingQuestion.parts);
      expect(chat.addToolOutput).toHaveBeenCalledOnce();
      const [copied] = chat.messages;
      assert(copied);
      copied.parts.push({ type: "text", text: "Local-only change" });
      expect(pendingQuestion.parts).toHaveLength(1);
    } finally {
      cleanup();
      clone.mockRestore();
    }
  });

  it("releases the asker once another participant answers the question", () => {
    const { cleanup, state } = createState({
      chat: makeChat([askerCopy]),
      messagesFromZero: [answeredElsewhere],
    });

    expect(state.pending).toBeUndefined();
    expect(state.promptBlocked).toBe(false);

    cleanup();
  });

  it("keeps a dismissal local until the user sends something", async () => {
    const chat = makeChat();
    const { cleanup, pending } = createPending(chat);

    await pending.skip(declined as never);

    expect(chat.addToolOutput).toHaveBeenCalledTimes(1);
    expect(chat.sendMessage).not.toHaveBeenCalled();

    cleanup();
  });
});
