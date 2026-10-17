import type { LegendListRef } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { ListMetrics } from "@/components/chat/model/chatStick";
import type { ChatListController } from "@/hooks/chat/types";
import { useEffect, useLayoutEffect, useRef } from "react";
import { EMPTY_METRICS, stickAllowed } from "@/components/chat/model/chatStick";

export interface ChatListScrollState {
  version: number;
  endProven: boolean;
  landing: boolean;
  reduceMotion: boolean;
  topInset?: number;
  bottomInset?: number;
  onCalmChange?: (calm: boolean) => void;
  onCalmScroll?: () => void;
}

interface ChatListScrollOptions {
  listRef: RefObject<LegendListRef | null>;
  controller: ChatListController;
  state: ChatListScrollState;
}

interface ScrollMotion {
  dragging: boolean;
  momentum: boolean;
}

interface CalmSignal {
  value: boolean | null;
  frame: number | null;
}

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

export const useChatListScroll = ({ listRef, controller, state }: ChatListScrollOptions) => {
  const reader = useRef<ScrollMotion>({ dragging: false, momentum: false });
  const metrics = useRef<ListMetrics>(EMPTY_METRICS);
  const calm = useRef<CalmSignal>({ value: null, frame: null });
  const latest = useRef(state);

  const isCalm = () =>
    !(latest.current.landing || reader.current.dragging || reader.current.momentum);

  const emitCalm = () => {
    const next = isCalm();
    if (calm.current.value === next) return;

    calm.current = { ...calm.current, value: next };
    latest.current.onCalmChange?.(next);
    if (next) latest.current.onCalmScroll?.();
  };

  const settleCalm = () => {
    if (!isCalm()) {
      emitCalm();
      return;
    }
    if (calm.current.frame !== null) return;

    calm.current = {
      ...calm.current,
      frame: requestAnimationFrame(() => {
        calm.current = { ...calm.current, frame: null };
        emitCalm();
      }),
    };
  };

  const setMotion = (motion: ScrollMotion) => {
    reader.current = motion;
    settleCalm();
  };

  const holdEnd = () => {
    const { dragging, momentum } = reader.current;
    if (latest.current.landing || dragging || momentum || !controller.isPinned()) return;

    void listRef.current?.scrollToEnd({ animated: false });
  };

  useLayoutEffect(() => {
    const { topInset = 0, bottomInset = 0 } = latest.current;
    const grown = (state.topInset ?? 0) > topInset || (state.bottomInset ?? 0) > bottomInset;
    latest.current = state;
    settleCalm();
    if (grown) holdEnd();
  });

  useEffect(
    () => () => {
      if (calm.current.frame !== null) cancelAnimationFrame(calm.current.frame);
    },
    [],
  );

  const report = (event: ScrollEvent) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    metrics.current = {
      offset: contentOffset.y,
      contentHeight: contentSize.height,
      viewportHeight: layoutMeasurement.height,
    };
    controller.reportScroll({
      ...metrics.current,
      user: reader.current.dragging || reader.current.momentum,
      version: latest.current.version,
    });
    if (calm.current.value === true && isCalm()) latest.current.onCalmScroll?.();
  };

  const reportLayout = () => {
    const { offset, contentHeight, viewportHeight } = metrics.current;
    if (viewportHeight === 0 || contentHeight === 0) return;

    controller.reportLayout({
      offset,
      contentHeight,
      viewportHeight,
      version: latest.current.version,
    });
  };

  const reportUnscrollable = () => {
    const { contentHeight, viewportHeight } = metrics.current;
    if (viewportHeight === 0 || contentHeight === 0 || contentHeight > viewportHeight) return;

    controller.reportScroll({
      offset: 0,
      contentHeight,
      viewportHeight,
      user: false,
      version: latest.current.version,
    });
  };

  return {
    stickToEnd: (instant: boolean) => {
      const { landing, endProven } = latest.current;
      const list = listRef.current;
      const gate = {
        dragging: reader.current.dragging,
        landing,
        endProven,
        listFollows: list?.getState().isWithinMaintainScrollAtEndThreshold ?? false,
      };
      if (!stickAllowed(gate)) return;

      void list?.scrollToEnd({ animated: !instant });
    },
    listProps: {
      onScroll: report,
      onScrollBeginDrag: () => {
        setMotion({ dragging: true, momentum: false });
      },
      onScrollEndDrag: (event: ScrollEvent) => {
        setMotion({ ...reader.current, dragging: false });
        report(event);
      },
      onMomentumScrollBegin: () => {
        setMotion({ ...reader.current, momentum: true });
      },
      onMomentumScrollEnd: (event: ScrollEvent) => {
        setMotion({ ...reader.current, momentum: false });
        report(event);
      },
      onContentSizeChange: (_width: number, height: number) => {
        metrics.current = { ...metrics.current, contentHeight: height };
        reportLayout();
        reportUnscrollable();
      },
      onLayout: (event: LayoutChangeEvent) => {
        metrics.current = { ...metrics.current, viewportHeight: event.nativeEvent.layout.height };
        reportUnscrollable();
      },
    },
  };
};
