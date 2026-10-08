/// <reference types="jest" />

import { renderHook, waitFor } from "@testing-library/react-native";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { useAgentClientTools } from "./useAgentClientTools";

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: jest.fn() }) }));
jest.mock("@reintersect/zero", () => ({ mutators: { ai: { rejectClientTool: jest.fn() } } }));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) =>
    jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/effect/client", () => ({ ReintersectClientRuntime: { runPromise: jest.fn() } }));
jest.mock("@/lib/effect/rpc", () => ({ ConnectionsRPCClient: {} }));

it("restores a pending client tool after a swallowed transport failure so it can retry", async () => {
  const pending = [
    {
      id: "assistant",
      role: "assistant",
      parts: [{ type: "tool-multiChoice", state: "input-available", toolCallId: "call" }],
    },
  ];
  const sdk = {
    messages: pending,
    status: "ready",
    error: undefined as Error | undefined,
    clearError: jest.fn(() => {
      sdk.status = "ready";
      sdk.error = undefined;
    }),
  };
  const addToolOutput = jest.fn(() => {
    sdk.messages = sdk.messages.map((message) => ({
      ...message,
      parts: message.parts.map((part) => ({ ...part, state: "output-available" })),
    }));
    return Promise.resolve();
  });
  const sendMessage = jest.fn(() => {
    if (sendMessage.mock.calls.length === 1) {
      sdk.status = "error";
      sdk.error = new Error("Network unavailable");
    } else {
      sdk.status = "ready";
      sdk.error = undefined;
    }
    return Promise.resolve();
  });
  const chat = { chat: sdk, addToolOutput, sendMessage };
  const { result } = renderHook(() =>
    useAgentClientTools({
      conversationId: "conversation",
      canWrite: true,
      providerReady: true,
      runStartedByMe: true,
      chat: chat as never,
      persistedMessages: pending as never,
      pendingConnectionId: undefined,
      pendingToolCallId: undefined,
      pendingToolkitSlug: undefined,
    }),
  );
  const output = { answers: [{ question: "Proceed?", selected: "reply" as const, reply: "Yes" }] };

  await expect(
    result.current({
      messageId: "assistant",
      toolCallId: "call",
      toolName: "multiChoice",
      output,
      resume: true,
    }),
  ).rejects.toThrow("Network unavailable");
  expect(sdk.messages[0]?.parts[0]?.state).toBe("input-available");
  expect(sdk.clearError).toHaveBeenCalledTimes(1);

  await result.current({
    messageId: "assistant",
    toolCallId: "call",
    toolName: "multiChoice",
    output,
    resume: true,
  });
  expect(sendMessage).toHaveBeenCalledTimes(2);
  expect(sdk.messages[0]?.parts[0]?.state).toBe("output-available");
});

it("auto-resumes an already connected app once, even when the resume fails", async () => {
  jest
    .mocked(ReintersectClientRuntime.runPromise)
    .mockResolvedValue([{ toolkitSlug: "linear", status: "ACTIVE" }] as never);
  const pending = [
    {
      id: "assistant",
      role: "assistant",
      parts: [{ type: "tool-createConnection", state: "input-available", toolCallId: "connect" }],
    },
  ];
  const sdk = {
    messages: pending,
    status: "ready",
    error: undefined as Error | undefined,
    clearError: jest.fn(() => {
      sdk.status = "ready";
    }),
  };
  const sendMessage = jest.fn(() => {
    sdk.status = "error";
    return Promise.resolve();
  });
  const chat = { chat: sdk, addToolOutput: jest.fn(() => Promise.resolve()), sendMessage };
  const options = {
    conversationId: "conversation",
    canWrite: true,
    providerReady: true,
    runStartedByMe: true,
    chat: chat as never,
    persistedMessages: pending as never,
    pendingConnectionId: "assistant",
    pendingToolCallId: "connect" as string | undefined,
    pendingToolkitSlug: "linear",
  };
  const { rerender } = renderHook(useAgentClientTools, { initialProps: options });

  await waitFor(() => expect(sdk.clearError).toHaveBeenCalledTimes(1));
  rerender({ ...options, pendingToolCallId: undefined });
  rerender(options);
  await waitFor(() => expect(ReintersectClientRuntime.runPromise).toHaveBeenCalledTimes(1));
  expect(sendMessage).toHaveBeenCalledTimes(1);
});
