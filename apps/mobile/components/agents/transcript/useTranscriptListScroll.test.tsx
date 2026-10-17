/// <reference types="jest" />

import type { LegendListRef } from "@legendapp/list/react-native";
import { act, renderHook } from "@testing-library/react-native";
import { useTranscriptListScroll } from "./useTranscriptListScroll";

interface PagingProps {
  readonly olderPending: boolean;
}

const scrollEvent = {
  nativeEvent: {
    contentOffset: { x: 0, y: 0 },
    contentSize: { width: 390, height: 4000 },
    layoutMeasurement: { width: 390, height: 800 },
  },
};

const listNearStart = (nearStart: { current: boolean }) => ({
  current: {
    getState: () => ({ isNearStart: nearStart.current }),
    scrollToEnd: jest.fn(async () => undefined),
  } as unknown as LegendListRef,
});

const renderScroll = (
  nearStart: { current: boolean },
  loadOlder: jest.Mock,
  initialProps: PagingProps,
) => {
  const listRef = listNearStart(nearStart);

  return renderHook(
    ({ olderPending }: PagingProps) =>
      useTranscriptListScroll({
        listRef,
        anchored: false,
        endProven: true,
        landing: false,
        ready: true,
        reduceMotion: false,
        paging: { hasOlder: true, olderPending, loadOlder },
      }),
    { initialProps },
  );
};

describe("useTranscriptListScroll older paging", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("asks for the previous page again once the pending page settles near the start", () => {
    const loadOlder = jest.fn();
    const scroll = renderScroll({ current: true }, loadOlder, { olderPending: true });

    expect(loadOlder).not.toHaveBeenCalled();

    scroll.rerender({ olderPending: false });

    expect(loadOlder).toHaveBeenCalledTimes(1);
  });

  it("asks for the previous page when scrolling comes to rest near the start", () => {
    const nearStart = { current: false };
    const loadOlder = jest.fn();
    const scroll = renderScroll(nearStart, loadOlder, { olderPending: false });

    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(loadOlder).not.toHaveBeenCalled();

    nearStart.current = true;
    act(() => {
      scroll.result.current.listProps.onScrollBeginDrag();
      scroll.result.current.listProps.onScrollEndDrag(scrollEvent as never);
      scroll.result.current.listProps.onMomentumScrollBegin();
    });
    expect(loadOlder).not.toHaveBeenCalled();

    act(() => {
      scroll.result.current.listProps.onMomentumScrollEnd(scrollEvent as never);
      jest.runOnlyPendingTimers();
    });
    expect(loadOlder).toHaveBeenCalledTimes(1);
  });
});
