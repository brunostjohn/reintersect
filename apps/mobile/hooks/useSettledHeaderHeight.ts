import { getDefaultHeaderHeight, useHeaderHeight } from "expo-router/react-navigation";
import { useLayoutEffect, useRef } from "react";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";

const settledByEstimate = new Map<number, number>();

export const useSettledHeaderHeight = () => {
  const height = useHeaderHeight();
  const frame = useSafeAreaFrame();
  const { top } = useSafeAreaInsets();
  const estimated = [
    getDefaultHeaderHeight(frame, false, top),
    getDefaultHeaderHeight(frame, true, top),
    getDefaultHeaderHeight(frame, false, 0),
    getDefaultHeaderHeight(frame, true, 0),
  ].includes(height);
  const estimate = useRef(estimated ? height : null);

  useLayoutEffect(() => {
    const from = estimate.current;
    if (from === null || from === height) return;

    settledByEstimate.set(from, height);
    estimate.current = null;
  }, [height]);

  return estimated ? (settledByEstimate.get(height) ?? height) : height;
};
