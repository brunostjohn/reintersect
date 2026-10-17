import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import type { FocusCells } from "./focusDepth";
import type { ChatFocus } from "./types";
import { useState, useSyncExternalStore } from "react";
import Animated, {
  makeMutable,
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { FOCUS_MOTION_MS, FOCUS_ORIGIN, focusLook } from "./focusDepth";
import { MACHINE_EASE } from "./machineMotion";

const ORIGIN = { transformOrigin: FOCUS_ORIGIN };

const NO_SUBSCRIPTION = () => () => {};

const ENGAGED = () => true;

interface FocusDepthValues {
  readonly opacity: SharedValue<number>;
  readonly scale: SharedValue<number>;
  readonly translateY: SharedValue<number>;
}

const focusDepthValues = (): FocusDepthValues => ({
  opacity: makeMutable(1),
  scale: makeMutable(1),
  translateY: makeMutable(0),
});

const depthStyle = ({ opacity, scale, translateY }: FocusDepthValues) => [
  ORIGIN,
  { opacity, transform: [{ translateY }, { scale }] },
];

interface FocusDepthDriverProps {
  readonly cells: SharedValue<FocusCells>;
  readonly rowKey: string;
  readonly depth: FocusDepthValues;
  readonly settleFirst: boolean;
}

const FocusDepthDriver = ({ cells, rowKey, depth, settleFirst }: FocusDepthDriverProps) => {
  const reduceMotion = useReducedMotion();
  const pendingSettle = useSharedValue(settleFirst);
  const { opacity, scale, translateY } = depth;

  useAnimatedReaction(
    () => cells.get()[rowKey],
    (cell, previous) => {
      const look = focusLook(cell, reduceMotion);

      if (previous === null && !pendingSettle.get()) {
        opacity.set(look.opacity);
        scale.set(look.scale);
        translateY.set(look.translateY);
        return;
      }

      const settle = (value: number) =>
        withDelay(
          look.delay,
          withTiming(value, { duration: FOCUS_MOTION_MS, easing: MACHINE_EASE }),
        );

      pendingSettle.set(false);
      opacity.set(settle(look.opacity));
      scale.set(settle(look.scale));
      translateY.set(settle(look.translateY));
    },
    [rowKey, reduceMotion],
  );

  return null;
};

const useFocusDepth = (focus: ChatFocus) => {
  const focusingNow = () => focus.snapshot().length > 0;
  const [mountedFocusing] = useState(focusingNow);
  const [depth, setDepth] = useState(() => (mountedFocusing ? focusDepthValues() : null));
  const focusing = useSyncExternalStore(
    depth === null ? focus.subscribe : NO_SUBSCRIPTION,
    depth === null ? focusingNow : ENGAGED,
  );

  if (focusing && depth === null) setDepth(focusDepthValues());

  return { depth, settleFirst: !mountedFocusing };
};

export interface FocusDepthRowProps {
  focus: ChatFocus;
  rowKey: string;
  conversationId: string | null;
  children: ReactNode;
}

export const FocusDepthRow = ({ focus, rowKey, conversationId, children }: FocusDepthRowProps) => {
  const { depth, settleFirst } = useFocusDepth(focus);

  return (
    <Animated.View
      style={depth === null ? undefined : depthStyle(depth)}
      onStartShouldSetResponderCapture={() => focus.isDimmed(conversationId)}
      onResponderRelease={focus.clear}
      testID={`focusDepthRow-${rowKey}`}
    >
      {depth === null ? null : (
        <FocusDepthDriver
          cells={focus.cells}
          rowKey={rowKey}
          depth={depth}
          settleFirst={settleFirst}
        />
      )}
      {children}
    </Animated.View>
  );
};
