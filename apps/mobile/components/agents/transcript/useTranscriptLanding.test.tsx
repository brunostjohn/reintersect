/// <reference types="jest" />

import type { LegendListRef } from "@legendapp/list/react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useTranscriptLanding } from "./useTranscriptLanding";

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

interface LandingProps {
  readonly rowCount: number;
  readonly targetIndex: number;
  readonly clearance: number;
}

const listWith = (scrollToIndex: jest.Mock) => ({
  current: { scrollToIndex } as unknown as LegendListRef,
});

const renderLanding = (scrollToIndex: jest.Mock, initialProps: LandingProps) =>
  renderHook(
    ({ rowCount, targetIndex, clearance }: LandingProps) =>
      useTranscriptLanding({
        listRef: listWith(scrollToIndex),
        anchored: true,
        rowCount,
        targetIndex,
        targetMissing: false,
        clearance,
      }),
    { initialProps },
  );

describe("useTranscriptLanding", () => {
  it("lands on ready without a second scroll when the target was in the first data", () => {
    const scrollToIndex = jest.fn(async () => undefined);
    const landing = renderLanding(scrollToIndex, { rowCount: 40, targetIndex: 12, clearance: 96 });

    expect(landing.result.current.initialScroll).toEqual({
      initialScrollAtEnd: false,
      initialScrollIndex: { index: 12, viewOffset: 96, viewPosition: 0 },
    });
    expect(landing.result.current.landed).toBe(false);

    act(() => landing.result.current.onReady());

    expect(landing.result.current.landed).toBe(true);
    expect(scrollToIndex).not.toHaveBeenCalled();
  });

  it("opens at the end and scrolls to a target that arrives after the first data", async () => {
    const scrollToIndex = jest.fn(async () => undefined);
    const landing = renderLanding(scrollToIndex, { rowCount: 40, targetIndex: -1, clearance: 96 });

    expect(landing.result.current.initialScroll).toEqual({ initialScrollAtEnd: true });

    landing.rerender({ rowCount: 60, targetIndex: 7, clearance: 96 });
    act(() => landing.result.current.onReady());

    expect(landing.result.current.landed).toBe(false);
    await waitFor(() => expect(landing.result.current.landed).toBe(true));
    expect(scrollToIndex).toHaveBeenCalledWith({
      index: 7,
      animated: false,
      viewOffset: 96,
      viewPosition: 0,
    });
  });

  it("scrolls again with the new clearance when the header settles before ready", async () => {
    const scrollToIndex = jest.fn(async () => undefined);
    const landing = renderLanding(scrollToIndex, { rowCount: 40, targetIndex: 12, clearance: 96 });

    landing.rerender({ rowCount: 40, targetIndex: 12, clearance: 104 });
    act(() => landing.result.current.onReady());

    expect(landing.result.current.landed).toBe(false);
    await waitFor(() => expect(landing.result.current.landed).toBe(true));
    expect(scrollToIndex).toHaveBeenCalledWith({
      index: 12,
      animated: false,
      viewOffset: 104,
      viewPosition: 0,
    });
  });
});
