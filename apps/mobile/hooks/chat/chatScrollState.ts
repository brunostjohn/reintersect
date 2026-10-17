import type { ViewportMetrics } from "./chatViewport";
import type { ChatScrollMetrics, ChatScrollReport } from "./types";
import { distanceFromEnd, nextPinned } from "./chatViewport";

export interface ChatScrollState {
  metrics: ViewportMetrics | null;
  version: number;
  pinned: boolean;
  userScrolled: boolean;
  reachedKey: string | null;
}

export const initialScrollState = (pinned: boolean): ChatScrollState => ({
  metrics: null,
  version: -1,
  pinned,
  userScrolled: false,
  reachedKey: null,
});

export const viewportOf = (metrics: ChatScrollMetrics) => ({
  offset: metrics.offset,
  distance: distanceFromEnd(metrics),
  viewportHeight: metrics.viewportHeight,
});

interface AdvanceScrollOptions {
  state: ChatScrollState;
  report: ChatScrollReport;
  endProven: boolean;
}

export const advanceScrollState = ({ state, report, endProven }: AdvanceScrollOptions) => {
  const metrics = viewportOf(report);
  const rising = state.metrics !== null && report.offset < state.metrics.offset - 0.5;

  return {
    ...state,
    metrics,
    version: report.version,
    pinned: nextPinned({
      pinned: state.pinned,
      user: report.user,
      rising,
      distance: metrics.distance,
      endProven,
    }),
    userScrolled: state.userScrolled || report.user,
  };
};
