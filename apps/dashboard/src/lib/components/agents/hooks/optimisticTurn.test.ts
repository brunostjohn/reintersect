import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it, vi } from "vitest";

vi.mock("@reintersect/zero/mutations", () => ({
  assistantPlaceholderMessage: (id: string, startedAt: number) => ({
    id,
    role: "assistant",
    parts: [],
    metadata: { startedAt },
  }),
}));

const { pushOptimisticTurn, removeOptimisticTurn } = await import("./optimisticTurn");

const createChat = (messages: AgentUIMessage[] = []) =>
  ({ messages }) as unknown as Chat<AgentUIMessage>;

const content = { type: "doc", content: [] };

describe("optimisticTurn", () => {
  it("appends the user bubble and the assistant placeholder in order", () => {
    const chat = createChat();

    pushOptimisticTurn({
      chat,
      userMessageId: "user-one",
      assistantMessageId: "assistant-one",
      content,
      startedAt: 1000,
    });

    expect(chat.messages.map((message) => message.id)).toStrictEqual(["user-one", "assistant-one"]);
    expect(chat.messages[0]?.parts).toStrictEqual([{ type: "data-userContent", data: content }]);
  });

  it("removes exactly the pushed pair and keeps earlier messages", () => {
    const chat = createChat([{ id: "earlier", role: "user", parts: [] } as AgentUIMessage]);

    pushOptimisticTurn({
      chat,
      userMessageId: "user-one",
      assistantMessageId: "assistant-one",
      content,
      startedAt: 1000,
    });
    removeOptimisticTurn({
      chat,
      userMessageId: "user-one",
      assistantMessageId: "assistant-one",
    });

    expect(chat.messages.map((message) => message.id)).toStrictEqual(["earlier"]);
  });
});
