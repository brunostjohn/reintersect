import type { ScrollView, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useEffect } from "react";
import {
  measure,
  useAnimatedRef,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { menuRowUnder } from "@/components/tabBar/menuLayout";
import { haptics } from "@/lib/haptics";

const OPEN_SPRING = { damping: 24, stiffness: 260, mass: 1 };
const CLOSE_SPRING = { damping: 34, stiffness: 320, mass: 1 };

export interface TabMenuMotionOptions {
  readonly open: boolean;
  readonly rowTops: ReadonlyArray<number>;
  readonly driving: SharedValue<boolean>;
}

export const useTabMenuMotion = ({ open, rowTops, driving }: TabMenuMotionOptions) => {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const isOpen = useSharedValue(false);
  const highlight = useSharedValue(-1);
  const contentRef = useAnimatedRef<View>();
  const viewportRef = useAnimatedRef<ScrollView>();
  const tick = haptics.select;

  useEffect(() => {
    if (driving.get() || isOpen.get() === open) return;
    isOpen.set(open);
    progress.set(
      reduceMotion ? Number(open) : withSpring(Number(open), open ? OPEN_SPRING : CLOSE_SPRING),
    );
  }, [open, driving, isOpen, progress, reduceMotion]);

  const showMenu = (shown: boolean) => {
    "worklet";
    if (isOpen.value === shown) return false;
    isOpen.value = shown;
    progress.value = reduceMotion
      ? Number(shown)
      : withSpring(Number(shown), shown ? OPEN_SPRING : CLOSE_SPRING);
    return true;
  };

  const trackRow = (absoluteY: number) => {
    "worklet";
    const content = measure(contentRef);
    const viewport = measure(viewportRef);
    if (!(content && viewport)) return;
    const index = menuRowUnder({
      y: absoluteY,
      contentTop: content.pageY,
      viewportTop: viewport.pageY,
      viewportBottom: viewport.pageY + viewport.height,
      tops: rowTops,
    });
    if (index === highlight.value) return;
    highlight.value = index;
    if (index >= 0) scheduleOnRN(tick);
  };

  return { progress, isOpen, highlight, contentRef, viewportRef, showMenu, trackRow };
};
