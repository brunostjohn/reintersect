import type { ReactNode } from "react";
import { createContext, useContext, useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useRowOwnedState } from "@/lib/lists/listRowKey";

const STEP_GAP = 8;
const STEP_ICON_TOP = 10;
const STEP_ICON_SIZE = 16;
const RAIL_INSET = 2;
const RAIL_WIDTH = 1;
const RAIL_DRAW_MS = 200;
const RAIL_EASE = Easing.bezier(0.23, 1, 0.32, 1);

const styles = StyleSheet.create({
  rail: {
    position: "absolute",
    left: (STEP_ICON_SIZE - RAIL_WIDTH) / 2,
    top: STEP_ICON_TOP + STEP_ICON_SIZE + RAIL_INSET,
    bottom: -(STEP_GAP + STEP_ICON_TOP - RAIL_INSET),
    width: RAIL_WIDTH,
    transformOrigin: "top",
  },
});

const ChainRailContext = createContext(false);

interface ChainStepProps {
  continues: boolean;
  children: ReactNode;
}

export const ChainStep = ({ continues, children }: ChainStepProps) => (
  <ChainRailContext.Provider value={continues}>{children}</ChainRailContext.Provider>
);

export const ChainStepDetail = ({ children }: { children: ReactNode }) => (
  <ChainRailContext.Provider value={false}>{children}</ChainRailContext.Provider>
);

export const useChainStepContinues = () => useContext(ChainRailContext);

const RailLine = ({ draws }: { draws: boolean }) => {
  const reduceMotion = useReducedMotion();
  const drawn = useSharedValue(draws && !reduceMotion ? 0 : 1);

  useEffect(() => {
    drawn.set(withTiming(1, { duration: RAIL_DRAW_MS, easing: RAIL_EASE }));
  }, [drawn]);

  const drawStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: drawn.get() }] }));

  return (
    <Animated.View
      pointerEvents="none"
      className="bg-muted-foreground/30"
      style={[styles.rail, drawStyle]}
    />
  );
};

export const ChainRail = () => {
  const continues = useChainStepContinues();
  const [mountedLast] = useRowOwnedState(!continues);

  return continues ? <RailLine draws={mountedLast} /> : null;
};
