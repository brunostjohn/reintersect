import type { LegendListRef } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import type { ChatListController } from "@/hooks/chat/types";
import type { OlderPaging } from "./transcriptPaging";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useChatListScroll } from "@/components/chat/useChatListScroll";
import { advanceScrollState, initialScrollState } from "@/hooks/chat/chatScrollState";
import { LOOKAHEAD_VIEWPORTS } from "@/hooks/chat/chatViewport";
import { canLoadOlder } from "./transcriptPaging";

interface TranscriptPaging extends OlderPaging {
  readonly loadOlder: () => void;
}

interface TranscriptListScrollOptions {
  readonly listRef: RefObject<LegendListRef | null>;
  readonly anchored: boolean;
  readonly endProven: boolean;
  readonly landing: boolean;
  readonly ready: boolean;
  readonly reduceMotion: boolean;
  readonly paging: TranscriptPaging;
  readonly topInset?: number;
  readonly bottomInset?: number;
  readonly onCalmChange?: (calm: boolean) => void;
}

const loadOlderNearStart = (listRef: RefObject<LegendListRef | null>, paging: TranscriptPaging) => {
  if (listRef.current?.getState().isNearStart) paging.loadOlder();
};

export const useTranscriptListScroll = ({
  listRef,
  anchored,
  endProven,
  landing,
  ready,
  reduceMotion,
  paging,
  topInset,
  bottomInset,
  onCalmChange,
}: TranscriptListScrollOptions) => {
  const scrollState = useRef(initialScrollState(!anchored));
  const latest = useRef({ endProven, paging, ready });
  const { hasOlder, olderPending } = paging;

  useLayoutEffect(() => {
    latest.current = { endProven, paging, ready };
  });

  useEffect(() => {
    if (ready && canLoadOlder({ hasOlder, olderPending })) {
      loadOlderNearStart(listRef, latest.current.paging);
    }
  }, [ready, hasOlder, olderPending, listRef]);

  const controller: ChatListController = {
    isPinned: () => scrollState.current.pinned,
    reportScroll: (report) => {
      scrollState.current = advanceScrollState({
        state: scrollState.current,
        report,
        endProven: latest.current.endProven,
      });
    },
    reportLayout: () => undefined,
    landed: () => undefined,
  };

  const scroll = useChatListScroll({
    listRef,
    controller,
    state: {
      version: 0,
      endProven,
      landing,
      reduceMotion,
      topInset,
      bottomInset,
      onCalmChange: (calm) => {
        const { ready: settled, paging: current } = latest.current;
        if (calm && settled && canLoadOlder(current)) loadOlderNearStart(listRef, current);
        onCalmChange?.(calm);
      },
    },
  });

  return {
    listProps: {
      ...scroll.listProps,
      onStartReached: () => {
        const { paging: current } = latest.current;
        if (canLoadOlder(current)) current.loadOlder();
      },
      onStartReachedThreshold: LOOKAHEAD_VIEWPORTS,
    },
  };
};
