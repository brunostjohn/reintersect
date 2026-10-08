/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides these globals in the native test runtime.

import type { NotificationKey } from "@reintersect/effect/schema";
import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";
import { useNotificationRead } from "./useNotificationRead";

const mockState: {
  focused: boolean;
  unread: Array<{ id: string; isSnoozed: boolean; readKeys: string[] }>;
  listener: ((state: "active" | "background") => void) | null;
  appState: "active" | "background";
} = { focused: false, unread: [], listener: null, appState: "active" };
const mockMutate = jest.fn();

jest.mock("expo-router", () => ({ useIsFocused: () => mockState.focused }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [mockState.unread, { type: "complete" }],
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { notifications: { paginated: (args: unknown) => args } },
  mutators: { notifications: { markReadByReadKey: (args: unknown) => args } },
}));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));

describe("useNotificationRead", () => {
  beforeEach(() => {
    mockState.focused = false;
    mockState.unread = [{ id: "first", isSnoozed: false, readKeys: ["circle"] }];
    mockState.listener = null;
    mockState.appState = "active";
    Object.defineProperty(AppState, "currentState", {
      configurable: true,
      get: () => mockState.appState,
    });
    jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
      mockState.listener = listener as (state: "active" | "background") => void;
      return { remove: jest.fn() };
    });
    mockMutate.mockClear();
  });

  afterEach(() => jest.restoreAllMocks());

  it("marks only while focused and foregrounded, including later notifications", () => {
    const { rerender } = renderHook(() => useNotificationRead("circle" as NotificationKey));
    expect(mockMutate).not.toHaveBeenCalled();

    mockState.focused = true;
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(1);

    act(() => mockState.listener?.("background"));
    mockState.unread = [{ id: "second", isSnoozed: false, readKeys: ["circle"] }];
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(1);

    act(() => mockState.listener?.("active"));
    expect(mockMutate).toHaveBeenCalledTimes(2);

    mockState.focused = false;
    mockState.unread = [{ id: "third", isSnoozed: false, readKeys: ["circle"] }];
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(2);
  });

  it("retries the same unread notification on the next focused visit after a rejected mark", () => {
    mockMutate.mockReturnValue({
      client: Promise.resolve({ type: "error", error: new Error("rejected") }),
      server: Promise.resolve({ type: "error", error: new Error("rejected") }),
    });
    mockState.focused = true;
    const { rerender } = renderHook(() => useNotificationRead("circle" as NotificationKey));
    expect(mockMutate).toHaveBeenCalledTimes(1);

    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(1);

    mockState.focused = false;
    rerender(undefined);
    mockState.focused = true;
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(2);
  });
});
