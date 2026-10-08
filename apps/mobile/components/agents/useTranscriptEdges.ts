import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { useAgentTranscriptWindow } from "@/components/agents/useAgentTranscriptWindow";
import { useRef } from "react";

const EDGE_THRESHOLD = 900;

export type AgentTranscriptWindow = ReturnType<typeof useAgentTranscriptWindow>;

export const useTranscriptEdges = (window: AgentTranscriptWindow) => {
  const gapBottom = useRef<number | null>(null);

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const top = nativeEvent.contentOffset.y;
    const bottom = nativeEvent.contentOffset.y + nativeEvent.layoutMeasurement.height;
    if (window.hasOlder && !window.olderPending && top < EDGE_THRESHOLD) window.loadOlder();
    if (
      window.gapAfterEventId !== undefined &&
      !window.newerPending &&
      gapBottom.current !== null &&
      bottom > gapBottom.current - EDGE_THRESHOLD
    )
      window.loadNewer();
  };

  const measureGap = ({ nativeEvent }: LayoutChangeEvent) => {
    gapBottom.current = nativeEvent.layout.y + nativeEvent.layout.height;
  };

  return { onScroll, measureGap };
};
