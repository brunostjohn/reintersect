/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides these globals in the native test runtime.

import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";
import { useCircleActivityVisit } from "./useCircleActivityVisit";

const mockState: {
  focused: boolean;
  appState: "active" | "background";
  listener: ((state: "active" | "background") => void) | null;
  member: { teamId: string; lastSeenActivityId: string | null };
} = {
  focused: false,
  appState: "active",
  listener: null,
  member: { teamId: "circle-1", lastSeenActivityId: "01old" },
};
const mockMutate = jest.fn();

jest.mock("expo-router", () => ({ useIsFocused: () => mockState.focused }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [mockState.member, { type: "complete" }],
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { circles: { meMember: (args: unknown) => args } },
  mutators: { teamMember: { markActivitySeen: (args: unknown) => args } },
}));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));

describe("useCircleActivityVisit", () => {
  beforeEach(() => {
    mockState.focused = false;
    mockState.appState = "active";
    mockState.listener = null;
    mockState.member = { teamId: "circle-1", lastSeenActivityId: "01old" };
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

  it("preserves the entry watermark and retries a rejected mark only on a later visible visit", () => {
    const circle = { id: "circle-1", latestActivityId: "02new" };
    const { rerender, result } = renderHook(() => useCircleActivityVisit("circle", circle));
    expect(mockMutate).not.toHaveBeenCalled();

    mockState.focused = true;
    rerender(undefined);
    expect(result.current).toBe("01old");
    expect(mockMutate).toHaveBeenCalledWith({
      teamId: "circle-1",
      throughActivityId: "02new",
    });

    mockState.member = { teamId: "circle-1", lastSeenActivityId: "02new" };
    rerender(undefined);
    expect(result.current).toBe("01old");

    act(() => mockState.listener?.("background"));
    expect(result.current).toBeUndefined();
    mockState.member = { teamId: "circle-1", lastSeenActivityId: "01old" };
    rerender(undefined);
    expect(mockMutate).toHaveBeenCalledTimes(1);

    act(() => mockState.listener?.("active"));
    expect(result.current).toBe("01old");
    expect(mockMutate).toHaveBeenCalledTimes(2);
  });
});
