/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { act, renderHook } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { haptics } from "@/lib/haptics";
import { useCopyFeedback } from "./useCopyFeedback";

jest.mock("@/lib/haptics", () => ({ haptics: { success: jest.fn() } }));

const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");

const flush = () => act(() => Promise.resolve());

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(haptics.success).mockClear();
  announce.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useCopyFeedback", () => {
  it("turns to copied with a success haptic, then returns after 1.2s", async () => {
    const { result } = renderHook(() => useCopyFeedback("https://shared.test/post/a"));

    act(() => result.current.copy(() => Promise.resolve(true)));
    await flush();

    expect(result.current.copied).toBe(true);
    expect(haptics.success).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(m.common_status_copied());

    act(() => jest.advanceTimersByTime(1199));
    expect(result.current.copied).toBe(true);

    act(() => jest.advanceTimersByTime(1));
    expect(result.current.copied).toBe(false);
  });

  it("stays put when the copy failed", async () => {
    const { result } = renderHook(() => useCopyFeedback("https://shared.test/post/a"));

    act(() => result.current.copy(() => Promise.resolve(false)));
    await flush();

    expect(result.current.copied).toBe(false);
    expect(haptics.success).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it("does not carry the check over to another link", async () => {
    const { result, rerender } = renderHook(
      ({ subject }: { subject: string }) => useCopyFeedback(subject),
      {
        initialProps: { subject: "https://shared.test/post/a" },
      },
    );

    act(() => result.current.copy(() => Promise.resolve(true)));
    await flush();
    rerender({ subject: "https://shared.test/post/b" });

    expect(result.current.copied).toBe(false);
  });
});
