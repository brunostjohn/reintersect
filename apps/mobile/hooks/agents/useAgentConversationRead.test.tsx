/// <reference types="jest" />

import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";
import { useAgentConversationRead } from "./useAgentConversationRead";

const mockMutate = jest.fn(() => ({
  client: Promise.resolve({ type: "success" }),
  server: Promise.resolve({ type: "success" }),
}));
const mockRunMutation = jest.fn();
const mockMarkConversationRead = jest.fn((args) => args);
const mockAppState: { listener: (state: string) => void } = { listener: () => undefined };

jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: mockMutate }) }));
jest.mock("@reintersect/zero", () => ({
  mutators: { ai: { markConversationRead: (args: unknown) => mockMarkConversationRead(args) } },
}));
jest.mock("@/lib/runMutation", () => ({
  runMutation: (...args: unknown[]) => mockRunMutation(...args),
}));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void) => require("react").useEffect(callback, [callback]),
}));

it("marks only a response observed while active and leaves a manual unread mark alone", () => {
  jest.useFakeTimers();
  Object.defineProperty(AppState, "currentState", {
    value: "active",
    writable: true,
    configurable: true,
  });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_name, listener) => {
    mockAppState.listener = listener as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
  const screen = renderHook(
    ({ response }: { response: number }) =>
      useAgentConversationRead({
        conversationId: "conversation",
        lastRespondedAt: response,
        ready: true,
        shareKind: undefined,
        isOwner: true,
      }),
    { initialProps: { response: 100 } },
  );

  act(() => {
    jest.advanceTimersByTime(1000);
  });
  expect(mockMarkConversationRead).toHaveBeenCalledTimes(1);
  screen.rerender({ response: 100 });
  act(() => {
    jest.advanceTimersByTime(1000);
  });
  expect(mockMarkConversationRead).toHaveBeenCalledTimes(1);

  act(() => {
    AppState.currentState = "background";
    mockAppState.listener("background");
  });
  screen.rerender({ response: 200 });
  act(() => {
    jest.advanceTimersByTime(2000);
  });
  expect(mockMarkConversationRead).toHaveBeenCalledTimes(1);

  act(() => {
    AppState.currentState = "active";
    mockAppState.listener("active");
  });
  act(() => {
    jest.advanceTimersByTime(1000);
  });
  expect(mockMarkConversationRead).toHaveBeenCalledTimes(2);
  jest.useRealTimers();
  jest.restoreAllMocks();
});
