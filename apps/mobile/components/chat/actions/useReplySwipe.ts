import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import {
  cancelAnimation,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { haptics } from "@/lib/haptics";
import { replySwipeArmed, replySwipeOffset } from "./replySwipe";

const ACTIVATE_PX = 12;
const FAIL_Y_PX = 10;
const SETTLE = { mass: 1, damping: 28, stiffness: 320 };

export interface ReplySwipeOptions {
  readonly enabled: boolean;
  readonly resetKey: string;
  readonly onReply: () => void;
}

export const useReplySwipe = ({ enabled, resetKey, onReply }: ReplySwipeOptions) => {
  const reduceMotion = useReducedMotion();
  const translation = useSharedValue(0);
  const armed = useSharedValue(false);
  const latestReply = useRef(onReply);
  const restingFor = useRef(resetKey);
  const [reply] = useState(() => guardMenuPress(() => latestReply.current()));
  const [rowStyle] = useState(() => ({ transform: [{ translateX: translation }] }));

  useLayoutEffect(() => {
    latestReply.current = onReply;
  });

  useLayoutEffect(() => {
    if (restingFor.current === resetKey) return;

    restingFor.current = resetKey;
    cancelAnimation(translation);
    translation.set(0);
    armed.set(false);
  }, [resetKey, translation, armed]);

  const gesture = useMemo(() => {
    const tick = haptics.tap;

    return Gesture.Pan()
      .enabled(enabled)
      .activeOffsetX(-ACTIVATE_PX)
      .failOffsetX(ACTIVATE_PX)
      .failOffsetY([-FAIL_Y_PX, FAIL_Y_PX])
      .onUpdate(({ translationX }) => {
        const pull = -translationX;
        const crossing = replySwipeArmed(pull);

        translation.set(-replySwipeOffset({ pull, reduceMotion }));
        if (crossing && !armed.get()) scheduleOnRN(tick);
        armed.set(crossing);
      })
      .onEnd((_event, success) => {
        if (success && armed.get()) scheduleOnRN(reply);
      })
      .onFinalize(() => {
        armed.set(false);
        translation.set(withSpring(0, SETTLE));
      });
  }, [enabled, reduceMotion, translation, armed, reply]);

  return { gesture, translation, rowStyle };
};
