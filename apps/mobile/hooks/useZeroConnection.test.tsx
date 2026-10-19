import { useConnectionState } from "@reintersect/database/zero/react";
import { act, renderHook } from "@testing-library/react-native";
import { useZeroConnection } from "@/hooks/useZeroConnection";

jest.mock("@reintersect/database/zero/react", () => ({
  useConnectionState: jest.fn(),
}));

const mockUseConnectionState = jest.mocked(useConnectionState);

beforeEach(() => {
  jest.useFakeTimers();
  mockUseConnectionState.mockReturnValue({ name: "initializing" });
});

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

test("does not report offline while Zero initializes", () => {
  const { result, rerender } = renderHook(() => useZeroConnection());

  act(() => jest.advanceTimersByTime(5000));
  expect(result.current.offline).toBe(false);

  mockUseConnectionState.mockReturnValue({ name: "connecting" });
  rerender(undefined);
  act(() => jest.advanceTimersByTime(4000));
  expect(result.current.offline).toBe(true);

  mockUseConnectionState.mockReturnValue({ name: "initializing" });
  rerender(undefined);
  expect(result.current.offline).toBe(false);
  act(() => jest.advanceTimersByTime(5000));
  expect(result.current.offline).toBe(false);
});
