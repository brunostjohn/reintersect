import type {
  TabGestureMode,
  TabGestureState,
  TabRelease,
} from "@/components/tabBar/tabGestureMachine";
import { useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import { useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
  releaseTabGesture,
  startTabGesture,
  stepTabGesture,
} from "@/components/tabBar/tabGestureMachine";
import { tabCapsuleTrack, tabSlotAt } from "@/components/tabBar/tabSlotGeometry";
import { revealCapsule, settleCapsule, useTabCapsule } from "@/components/tabBar/useTabCapsule";
import { useTabMenuMotion } from "@/components/tabBar/useTabMenuMotion";
import { haptics } from "@/lib/haptics";

const LIFT_SPRING = { damping: 20, stiffness: 420, mass: 1 };
const LIFT_SCALE = 1.04;
const FOLLOW_SPRING = { damping: 52, stiffness: 900, mass: 1 };
const ACTIVATE_DISTANCE = 8;

interface TouchPoint {
  readonly x: number;
  readonly y: number;
  readonly absoluteY: number;
}

export interface TabBarGestureOptions {
  readonly open: boolean;
  readonly rowTops: ReadonlyArray<number>;
  readonly slots: number;
  readonly slotWidth: number;
  readonly landable: ReadonlyArray<boolean>;
  readonly currentSlot: number;
  readonly snap: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onRelease: (release: TabRelease) => void;
}

export const useTabBarGesture = ({
  open,
  rowTops,
  slots,
  slotWidth,
  landable,
  currentSlot,
  snap,
  onOpenChange,
  onRelease,
}: TabBarGestureOptions) => {
  const reduceMotion = useReducedMotion();
  const handle = slots - 1;
  const restIndex = open ? handle : currentSlot;
  const { position, presence, held } = useTabCapsule({ restIndex, snap });
  const menu = useTabMenuMotion({ open, rowTops, driving: held });
  const { isOpen, highlight, showMenu, trackRow } = menu;
  const startedOpen = useSharedValue(false);
  const machine = useSharedValue<TabGestureState>({ mode: "slots", extremeY: 0, anchorX: 0 });
  const lift = useSharedValue(1);
  const hovered = useSharedValue(-1);
  const [activeIndex, setActiveIndex] = useState<number>();
  const [menuShown, setMenuShown] = useState<boolean>();

  const cueMenu = (shown: boolean) => {
    if (shown) {
      haptics.tap();
    } else {
      haptics.select();
    }
    setMenuShown(shown);
  };

  const crossSlot = (index: number) => {
    haptics.select();
    setActiveIndex(index);
  };

  const finish = (outcome: TabRelease) => {
    setActiveIndex(undefined);
    setMenuShown(undefined);
    onRelease(outcome);
  };

  const holdLift = (lifted: boolean) => {
    "worklet";
    if (reduceMotion) return;
    lift.value = withSpring(lifted ? LIFT_SCALE : 1, LIFT_SPRING);
  };

  const toggleMenu = (shown: boolean) => {
    "worklet";
    if (showMenu(shown)) scheduleOnRN(cueMenu, shown);
  };

  const trackSlot = (x: number) => {
    "worklet";
    const track = tabCapsuleTrack({ x, slotWidth, slots });
    position.value = reduceMotion ? track : withSpring(track, FOLLOW_SPRING);
    const index = tabSlotAt({ x, slotWidth, slots });
    if (index === hovered.value) return;
    hovered.value = index;
    scheduleOnRN(crossSlot, index);
  };

  const enterMode = (next: TabGestureMode) => {
    "worklet";
    if (next === "menu") {
      toggleMenu(true);
      holdLift(false);
      settleCapsule({ position, presence, index: handle, reduceMotion });
      hovered.value = handle;
      scheduleOnRN(setActiveIndex, handle);
      return;
    }
    highlight.value = -1;
    toggleMenu(false);
    holdLift(true);
  };

  const step = (point: TouchPoint) => {
    "worklet";
    const previous = machine.value;
    const next = stepTabGesture(previous, point);
    machine.value = next;
    if (next.mode !== previous.mode) enterMode(next.mode);
    if (next.mode === "slots") {
      trackSlot(point.x);
      return;
    }
    trackRow(point.absoluteY);
  };

  const landingSlot = (outcome: TabRelease) => {
    "worklet";
    if (outcome.type === "tab") return outcome.index;
    if (isOpen.value) return handle;
    return currentSlot;
  };

  const gesture = Gesture.Pan()
    .enabled(slotWidth > 0)
    .minDistance(ACTIVATE_DISTANCE)
    .onBegin(() => {
      if (!isOpen.value) holdLift(true);
    })
    .onStart((event) => {
      const originX = event.x - event.translationX;
      const state = startTabGesture({
        x: originX,
        y: event.y - event.translationY,
        open: isOpen.value,
      });
      machine.value = state;
      startedOpen.value = isOpen.value;
      held.value = true;
      hovered.value = state.mode === "menu" ? handle : tabSlotAt({ x: originX, slotWidth, slots });
      scheduleOnRN(setActiveIndex, hovered.value);
      revealCapsule({ position, presence, at: tabCapsuleTrack({ x: originX, slotWidth, slots }) });
      step(event);
    })
    .onTouchesUp((event) => {
      const [touch] = event.changedTouches;
      if (held.value || isOpen.value || touch === undefined) return;
      const index = tabSlotAt({ x: touch.x, slotWidth, slots });
      if (index === handle || index === currentSlot || landable[index] !== true) return;
      settleCapsule({ position, presence, index, reduceMotion });
    })
    .onUpdate((event) => step(event))
    .onEnd((event, success) => {
      const outcome = releaseTabGesture({
        mode: machine.value.mode,
        slot: success ? hovered.value : -1,
        row: success ? highlight.value : -1,
        landable,
        currentSlot,
        startedOpen: startedOpen.value,
        travelY: success ? event.translationY : 0,
        velocityY: success ? event.velocityY : 0,
      });
      if (outcome.type === "open") toggleMenu(true);
      if (outcome.type === "close" || outcome.type === "row") showMenu(false);
      if (isOpen.value !== startedOpen.value) scheduleOnRN(onOpenChange, isOpen.value);
      settleCapsule({ position, presence, index: landingSlot(outcome), reduceMotion });
      scheduleOnRN(finish, outcome);
    })
    .onFinalize(() => {
      held.value = false;
      hovered.value = -1;
      highlight.value = -1;
      holdLift(false);
    });

  return {
    gesture,
    lift,
    menu,
    position,
    presence,
    activeIndex,
    menuShown,
    restIndex,
  };
};
