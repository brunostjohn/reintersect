import type { ChatListController, ChatWindow } from "@/hooks/chat/types";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  useAnimatedReaction,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { MACHINE_EASE } from "@/components/circleChat/machine/machineMotion";
import { CHAT_HEADER_BLUR_DEPTH } from "@/components/native/scrollEdge";
import {
  PANE_OFFSET_UNRESOLVED,
  paneCoveredAt,
  paneHeaderCovered,
  paneScrollOffset,
} from "./paneCollapse";
import { PANE_START_SLOT } from "./paneLayout";
import { createPaneStore } from "./paneStore";

const PANE_BLOCK_ESTIMATE = 120;
const PILL_SWAP = { duration: 200, easing: MACHINE_EASE };

interface PaneCollapseOptions<TRow> {
  readonly window: ChatWindow<TRow>;
  readonly headPresent: boolean;
}

export const usePaneCollapse = <TRow>({ window, headPresent }: PaneCollapseOptions<TRow>) => {
  const scrollOffset = useSharedValue(PANE_OFFSET_UNRESOLVED);
  const reported = useSharedValue(0);
  const blockBottom = useSharedValue(PANE_BLOCK_ESTIMATE);
  const swap = useSharedValue(0);
  const latestBlock = useRef(PANE_BLOCK_ESTIMATE);
  const nativeOffset = useRef(false);
  const [cover] = useState(() => createPaneStore(false));
  const reduceMotion = useReducedMotion();
  const { controller } = window;

  const tracked = useMemo(() => {
    const report = (offset: number) => {
      if (!nativeOffset.current) reported.set(offset);
    };

    const watched: ChatListController = {
      ...controller,
      reportScroll: (scroll) => {
        report(scroll.offset);
        controller.reportScroll(scroll);
      },
      reportLayout: (metrics) => {
        report(metrics.offset);
        controller.reportLayout(metrics);
      },
    };

    return {
      controller: watched,
      measureBlock: (bottom: number) => {
        if (bottom === latestBlock.current) return;

        latestBlock.current = bottom;
        blockBottom.set(bottom);
      },
    };
  }, [controller, reported, blockBottom]);

  const listed = window.status === "ready" && !window.empty;
  const headless = !headPresent;
  const opening = window.landing?.veiled === true;
  const covered = useDerivedValue(
    () =>
      paneHeaderCovered({
        listed,
        headless,
        offset: paneScrollOffset({ native: scrollOffset.get(), reported: reported.get() }),
        coveredAt: paneCoveredAt({
          startSlot: PANE_START_SLOT,
          blockBottom: blockBottom.get(),
          edgeDepth: CHAT_HEADER_BLUR_DEPTH,
        }),
      }),
    [listed, headless],
  );

  const markNativeOffset = useCallback(() => {
    nativeOffset.current = true;
  }, []);

  useAnimatedReaction(
    () => !Number.isNaN(scrollOffset.get()),
    (resolved, previous) => {
      if (resolved && previous !== true) scheduleOnRN(markNativeOffset);
    },
    [scrollOffset, markNativeOffset],
  );

  const setCovered = cover.set;

  useAnimatedReaction(
    () => covered.get(),
    (next, previous) => {
      if (next === previous) return;

      const target = next ? 1 : 0;
      const instant = reduceMotion || opening || previous === null;

      swap.set(instant ? target : withTiming(target, PILL_SWAP));
      scheduleOnRN(setCovered, next);
    },
    [covered, swap, reduceMotion, opening, setCovered],
  );

  return {
    swap,
    cover,
    scrollOffset,
    window: { ...window, controller: tracked.controller },
    measureBlock: tracked.measureBlock,
  };
};
