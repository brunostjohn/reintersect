import type { StatusState } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ReactNode } from "react";
import { STATUS_PRESENTATIONS } from "@reintersect/tiptap/isomorphic/blockUiView";
import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { BlockGlyph } from "./BlockGlyph";
import { useBlockLive } from "./live";
import { useToneInk } from "./tones";

const SPIN_MS = 1000;

const Spinning = ({ children }: { children: ReactNode }) => {
  const live = useBlockLive();
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !live) return;

    turn.set(withRepeat(withTiming(360, { duration: SPIN_MS, easing: Easing.linear }), -1));

    return () => cancelAnimation(turn);
  }, [turn, reduceMotion, live]);

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));

  return <Animated.View style={style}>{children}</Animated.View>;
};

export interface StatusIconProps {
  readonly state: StatusState;
  readonly size?: number;
}

export const StatusIcon = ({ state, size = 14 }: StatusIconProps) => {
  const { tone, glyph } = STATUS_PRESENTATIONS[state];
  const color = useToneInk(tone);
  const mark = <BlockGlyph name={glyph} size={size} color={color} />;

  return state === "running" ? <Spinning>{mark}</Spinning> : mark;
};
