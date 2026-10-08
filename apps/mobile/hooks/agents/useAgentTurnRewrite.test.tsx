/// <reference types="jest" />

import { act, renderHook } from "@testing-library/react-native";
import { useAgentTurnRewrite } from "./useAgentTurnRewrite";

const mockMutate = jest.fn(() => ({}));
const mockAwaitMutation = jest.fn(async (_value: unknown) => undefined);

jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: mockMutate }) }));
jest.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      regenerateAssistantMessage: (args: unknown) => args,
      editUserMessage: (args: unknown) => args,
    },
  },
}));
jest.mock("@/lib/agents/mutation", () => ({
  awaitAgentMutation: (value: unknown) => mockAwaitMutation(value),
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

beforeEach(() => {
  mockMutate.mockClear();
  mockAwaitMutation.mockClear();
});

it("retries the HTTP rewrite after its server mutation committed without replaying deletion", async () => {
  const persisted = [
    { id: "assistant", role: "assistant", parts: [{ type: "text", text: "Old answer" }] },
  ];
  const sdk = {
    messages: persisted,
    status: "ready",
    error: undefined as Error | undefined,
    clearError: jest.fn(() => {
      sdk.status = "ready";
      sdk.error = undefined;
    }),
  };
  const regenerate = jest.fn(() => {
    if (regenerate.mock.calls.length === 1) {
      sdk.status = "error";
      sdk.error = new Error("Transport failed");
    }
    return Promise.resolve();
  });
  const chat = { chat: sdk, regenerate, resumeStream: jest.fn() };
  const screen = renderHook(() =>
    useAgentTurnRewrite({
      conversationId: "conversation",
      canWrite: true,
      providerReady: true,
      isGenerating: false,
      latestTurnCompacted: false,
      lastUserEventId: "event",
      persistedMessages: persisted as never,
      streamId: null,
      chat: chat as never,
    }),
  );

  await act(async () => {
    await expect(screen.result.current.regenerate("assistant")).rejects.toThrow("Transport failed");
  });
  expect(screen.result.current.retryPending).toBe(true);
  expect(mockAwaitMutation).toHaveBeenCalledTimes(1);

  await act(async () => {
    await screen.result.current.retry();
  });
  expect(regenerate).toHaveBeenCalledTimes(2);
  expect(mockAwaitMutation).toHaveBeenCalledTimes(1);
  expect(screen.result.current.retryPending).toBe(false);
});

it("keeps the committed edited prefix instead of resurrecting deleted replies after a failed resend", async () => {
  const persisted = [
    {
      id: "user",
      role: "user",
      parts: [{ type: "data-userContent", data: { type: "doc", content: [] } }],
    },
    { id: "old-assistant", role: "assistant", parts: [{ type: "text", text: "Old answer" }] },
  ];
  const sdk = {
    messages: persisted,
    status: "ready",
    error: undefined as Error | undefined,
    clearError: jest.fn(() => {
      sdk.status = "ready";
      sdk.error = undefined;
    }),
  };
  const sendMessage = jest.fn(() => {
    sdk.status = "error";
    sdk.error = new Error("Resend rejected");
    return Promise.resolve();
  });
  const chat = { chat: sdk, sendMessage };
  const screen = renderHook(() =>
    useAgentTurnRewrite({
      conversationId: "conversation",
      canWrite: true,
      providerReady: true,
      isGenerating: false,
      latestTurnCompacted: false,
      lastUserEventId: "event",
      persistedMessages: persisted as never,
      streamId: null,
      chat: chat as never,
    }),
  );
  const content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Edited" }] }],
  };

  await expect(
    screen.result.current.saveEditedMessage({ userMessageId: "user", eventId: "event", content }),
  ).rejects.toThrow("Resend rejected");
  expect(sdk.messages).toHaveLength(1);
  expect(sdk.messages[0]?.parts[0]).toMatchObject({ data: content });
  expect(sdk.messages.some((message) => message.id === "old-assistant")).toBe(false);
});
