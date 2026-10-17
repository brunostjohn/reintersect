import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ChatRowFlash } from "@/components/chat/rows/types";
import { useQuery } from "@reintersect/database/zero/react";
import {
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  getCircleChatPaneEventsPageQuery,
  queries,
} from "@reintersect/zero";
import { useEffect, useRef, useState } from "react";
import { useChatWindow } from "@/hooks/chat/useChatWindow";
import { isPaneHeadPresent, paneRowKey } from "./paneTimeline";

const FLASH_CLEAR_MS = 5000;

interface PaneTimelineOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly openAt: string | null;
}

interface PaneCursor {
  readonly id: string;
  readonly sortPath: string;
}

export const usePaneTimeline = ({ teamId, postId, openAt }: PaneTimelineOptions) => {
  const [flash, setFlash] = useState<ChatRowFlash | null>(null);
  const quietLanding = useRef<string | null>(null);
  const [firstPage] = useQuery(
    getCircleChatPaneEventsPageQuery({ teamId, postId, dir: "forward", limit: 1, start: null }),
    { ttl: "1m" },
  );

  const chatWindow = useChatWindow<CircleChatPaneEventRow, PaneCursor>({
    scope: postId,
    pageSize: CIRCLE_CHAT_PANE_PAGE_SIZE,
    openAt,
    pageQuery: ({ dir, limit, start, inclusive }) =>
      getCircleChatPaneEventsPageQuery({ teamId, postId, dir, limit, start, inclusive }),
    singleQuery: (key) => queries.circleChat.paneEvent({ teamId, postId, rowKey: key }),
    keyOf: paneRowKey,
    cursorOf: ({ id, sortPath }) => ({ id, sortPath }),
    onLanded: ({ key, source }) => {
      if (quietLanding.current === key) {
        quietLanding.current = null;

        return;
      }

      setFlash((current) => ({
        key,
        id: (current?.id ?? 0) + 1,
        kind: source === "open" ? "permalink" : "navigation",
      }));
    },
  });

  useEffect(() => {
    if (flash === null) return;

    const clear = setTimeout(
      () => setFlash((current) => (current?.id === flash.id ? null : current)),
      FLASH_CLEAR_MS,
    );

    return () => clearTimeout(clear);
  }, [flash]);

  const firstRow = firstPage?.[0] ?? (chatWindow.startProven ? chatWindow.rows[0] : undefined);
  const firstKey = firstRow === undefined ? null : paneRowKey(firstRow);
  const headPresent = isPaneHeadPresent({ firstKey, rows: chatWindow.rows, keyOf: paneRowKey });

  const toTop = () => {
    if (firstKey === null) return;

    quietLanding.current = firstKey;
    chatWindow.scrollToKey(firstKey);
  };

  return { chatWindow, flash, firstKey, headPresent, toTop, jumpTo: chatWindow.scrollToKey };
};
