import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { toolInvocation } from "@reintersect/database/agentFixtures";
import { describe, expect, it, vi } from "vitest";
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

const makeChat = () => ({
  messages: [pendingQuestion],
  status: "ready",
  addToolOutput: vi.fn(async () => {}),
  sendMessage: vi.fn(async () => {}),
});

const createState = (chat: ReturnType<typeof makeChat>, isGenerating = false) => {
  const holder: { state?: ReturnType<typeof useClientTools> } = {};

  const cleanup = $effect.root(() => {
    holder.state = useClientTools(() => ({
      chat: chat as unknown as Chat<AgentUIMessage>,
      messagesFromZero: [pendingQuestion],
      isGenerating,
    }));
  });

  const { state } = holder;
  if (!state) throw new Error("Expected client tool state");

  return { cleanup, state };
};

const createPending = (chat: ReturnType<typeof makeChat>) => {
  const { cleanup, state } = createState(chat);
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
    const { cleanup, state } = createState(makeChat(), true);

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
