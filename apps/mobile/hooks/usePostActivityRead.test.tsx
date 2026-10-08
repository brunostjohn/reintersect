/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides these globals in the native test runtime.

import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";
import { usePostActivityRead } from "./usePostActivityRead";

const mockState: {
  focused: boolean;
  appState: "active" | "background";
  listener: ((state: "active" | "background") => void) | null;
} = { focused: false, appState: "active", listener: null };
const mockMutate = jest.fn();

jest.mock("expo-router", () => ({ useIsFocused: () => mockState.focused }));
jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: mockMutate }) }));
jest.mock("@reintersect/zero", () => ({
  mutators: { post: { clearUnreadActivity: (args: unknown) => args } },
}));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));

describe("usePostActivityRead", () => {
  beforeEach(() => {
    mockState.focused = false;
    mockState.appState = "active";
    mockState.listener = null;
    Object.defineProperty(AppState, "currentState", {
      configurable: true,
      get: () => mockState.appState,
    });
    jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
      mockState.listener = listener as (state: "active" | "background") => void;
      return { remove: jest.fn() };
    });
    mockMutate.mockReset();
    mockMutate.mockReturnValue({
      client: Promise.resolve({ type: "error", error: new Error("rejected") }),
      server: Promise.resolve({ type: "error", error: new Error("rejected") }),
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it("does not erase unread activity while hidden and retries on a later visit", () => {
    const { rerender } = renderHook(() => usePostActivityRead("post-1", "activity-1"));
    expect(mockMutate).not.toHaveBeenCalled();

    mockState.focused = true;
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockMutate.mock.calls[0]?.[0]).toMatchObject({
      postId: "post-1",
      throughActivityId: "activity-1",
    });

    act(() => mockState.listener?.("background"));
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(1);

    act(() => mockState.listener?.("active"));
    expect(mockMutate).toHaveBeenCalledTimes(2);

    mockState.focused = false;
    rerender(undefined);
    mockState.focused = true;
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(3);
  });
});
