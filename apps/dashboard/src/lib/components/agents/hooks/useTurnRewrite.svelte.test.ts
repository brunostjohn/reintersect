import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentChat } from "$lib/components/agents/live";
import { assert, describe, expect, it, vi } from "vitest";
import { useTurnRewrite } from "./useTurnRewrite.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn((_request: unknown) => ({ server: Promise.resolve({ type: "success" }) })),
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => undefined }));
vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      regenerateAssistantMessage: (args: unknown) => ({ name: "regenerate", args }),
      editUserMessage: (args: unknown) => ({ name: "edit", args }),
      continueGeneration: (args: unknown) => ({ name: "continue", args }),
    },
  },
}));
vi.mock("@reintersect/zero-svelte", () => ({ useZero: () => ({ mutate: mocks.mutate }) }));

const PROMPT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Ask" }] }],
};

const EDITED = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Ask again" }] }],
};

interface ChatCall {
  messages: AgentUIMessage[];
}

interface RootEventFixture {
  id: string;
  userMessage?: { id: string; content: unknown };
  assistantMessage?: { id: string };
}

const makeChat = () => {
  const calls: ChatCall[] = [];
  const chat = {
    messages: [] as AgentUIMessage[],
    regenerate: vi.fn((_options: unknown) => {
      calls.push({ messages: chat.messages });
      return Promise.resolve();
    }),
    sendMessage: vi.fn((_message: unknown, _options: unknown) => {
      calls.push({ messages: chat.messages });
      return Promise.resolve();
    }),
  };

  return { calls, chat };
};

const createRewrite = (rootEvents: readonly RootEventFixture[]) => {
  const { calls, chat } = makeChat();
  const holder: { rewrite?: ReturnType<typeof useTurnRewrite> } = {};
  const cleanup = $effect.root(() => {
    holder.rewrite = useTurnRewrite(() => ({
      chat: chat as unknown as AgentChat,
      conversationId: "conversation-a",
      latestTurnCompacted: false,
      turnSettled: true,
      rootEvents,
      onGenerationQueued: vi.fn(),
      onGenerationRejected: vi.fn(),
    }));
  });
  const { rewrite } = holder;
  assert(rewrite);

  return { calls, chat, cleanup, rewrite };
};

describe("useTurnRewrite", () => {
  it("regenerates from skeletons ending in the prompt that asked, carried as plain content", async () => {
    const prompt = $state(structuredClone(PROMPT));
    const { chat, cleanup, rewrite } = createRewrite([
      { id: "user-event-0", userMessage: { id: "user-0", content: PROMPT } },
      { id: "assistant-event-0", assistantMessage: { id: "assistant-0" } },
      { id: "user-event-1", userMessage: { id: "user-1", content: prompt } },
      { id: "assistant-event-1", assistantMessage: { id: "assistant-1" } },
    ]);

    await rewrite.regenerate("assistant-1");

    expect(chat.messages).toStrictEqual([
      { id: "user-0", role: "user", parts: [] },
      { id: "assistant-0", role: "assistant", parts: [] },
      { id: "user-1", role: "user", parts: [{ type: "data-userContent", data: PROMPT }] },
      { id: "assistant-1", role: "assistant", parts: [] },
    ]);
    expect(() => structuredClone(chat.messages)).not.toThrow();
    expect(chat.regenerate).toHaveBeenCalledWith({
      messageId: "assistant-1",
      body: {
        streamId: expect.any(String),
        assistantMessageId: expect.any(String),
        eventId: "user-event-1",
      },
    });

    cleanup();
  });

  it("does nothing to regenerate without a prompt to answer", async () => {
    const { chat, cleanup, rewrite } = createRewrite([
      { id: "assistant-event-0", assistantMessage: { id: "assistant-0" } },
    ]);

    await rewrite.regenerate("assistant-0");

    expect(chat.regenerate).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();

    cleanup();
  });

  it("resends an edited prompt against skeletons of the root messages", async () => {
    const edited = $state(structuredClone(EDITED));
    const { calls, chat, cleanup, rewrite } = createRewrite([
      { id: "user-event-0", userMessage: { id: "user-0", content: PROMPT } },
      { id: "assistant-event-0", assistantMessage: { id: "assistant-0" } },
    ]);

    expect(await rewrite.resendEditedMessage({ content: edited, userMessageId: "user-0" })).toBe(
      true,
    );

    expect(calls[0]?.messages).toStrictEqual([
      { id: "user-0", role: "user", parts: [] },
      { id: "assistant-0", role: "assistant", parts: [] },
    ]);
    expect(chat.sendMessage).toHaveBeenCalledWith(
      { messageId: "user-0", role: "user", parts: [{ type: "data-userContent", data: EDITED }] },
      {
        body: {
          streamId: expect.any(String),
          assistantMessageId: expect.any(String),
          eventId: "user-event-0",
        },
      },
    );

    const [[sent]] = chat.sendMessage.mock.calls as unknown as [[AgentUIMessage]];

    expect(() => structuredClone(sent)).not.toThrow();

    cleanup();
  });
});
