import type { CircleChatStreamRow } from "@reintersect/zero";
import type { ChatRowFlash } from "@/components/chat/rows/types";
import type { UnreadRange } from "@/hooks/chat/types";
import type { StreamRowMemos } from "./circleStreamRows";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { teamMemberReadState } from "@reintersect/zero/helpers";
import { Array } from "effect";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { conversationMarks } from "@/components/chat/model/chatGrouping";
import { useChatWindow } from "@/hooks/chat/useChatWindow";
import { useMyMemberId } from "@/lib/member";
import { CIRCLE_CHAT_MOBILE_PAGE_SIZE, circleStreamPage } from "./circleChatPreload";
import {
  latchableUnreadRange,
  sameMarks,
  streamMarkItem,
  streamRowCache,
  streamRowKey,
} from "./circleStreamRows";
import { useCircleChatRead } from "./useCircleChatRead";
import { useHeldStreamWindow } from "./useStreamCards";

const FLASH_CLEAR_MS = 5000;

interface CircleChatStreamOptions {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly permalinkId: string | null;
}

interface LatchedUnreadRange {
  readonly teamId: string;
  readonly range: UnreadRange | null;
}

const useLatchedUnreadRange = (teamId: string) => {
  const [membership, membershipDetails] = useQuery(queries.circleChat.membership({ teamId }));
  const [latched, setLatched] = useState<LatchedUnreadRange | null>(null);
  const settled = membershipDetails.type === "complete" || membershipDetails.type === "error";
  const candidate = latchableUnreadRange({ membership, settled });
  const held = latched?.teamId === teamId ? latched : null;

  if (held === null && candidate !== undefined) setLatched({ teamId, range: candidate });

  return { membership, range: held === null ? candidate : held.range };
};

export const useCircleChatStream = ({ teamId, teamSlug, permalinkId }: CircleChatStreamOptions) => {
  const memberId = useMyMemberId();
  const { membership, range } = useLatchedUnreadRange(teamId);
  const [flash, setFlash] = useState<ChatRowFlash | null>(null);
  const atEnd = useRef(false);
  const reachedEnd = useCircleChatRead({
    teamId,
    readEntryId: membership === undefined ? null : teamMemberReadState(membership).chatReadEntryId,
    isAtEnd: () => atEnd.current,
  });

  const chatWindow = useChatWindow<CircleChatStreamRow, { id: string }>({
    scope: teamId,
    pageSize: CIRCLE_CHAT_MOBILE_PAGE_SIZE,
    openAt: permalinkId,
    pageQuery: (args) => circleStreamPage({ teamId, args }),
    singleQuery: (key) => queries.circleChat.streamEntry({ teamId, key }),
    keyOf: streamRowKey,
    cursorOf: ({ id }) => ({ id }),
    unread: {
      range,
      positionOf: ({ id }) => id,
      isOwn: ({ message }) => message?.author?.memberId === memberId,
      cursorAt: (id) => ({ id }),
    },
    onLanded: ({ key, source }) => {
      if (source === "unread") return;

      setFlash((current) => ({
        key,
        id: (current?.id ?? 0) + 1,
        kind: source === "open" ? "permalink" : "navigation",
      }));
    },
    onReachedEnd: ({ id }) => reachedEnd(id),
  });

  useLayoutEffect(() => {
    atEnd.current = chatWindow.isAtEnd;
  });

  useEffect(() => {
    if (flash === null) return;

    const clear = setTimeout(
      () => setFlash((current) => (current?.id === flash.id ? null : current)),
      FLASH_CLEAR_MS,
    );

    return () => clearTimeout(clear);
  }, [flash]);

  const held = useHeldStreamWindow({ teamId, chatWindow });
  const [memos] = useState<StreamRowMemos>(() => new WeakMap());
  const rows = useMemo(
    () =>
      streamRowCache({
        context: {
          viewerId: memberId,
          teamSlug,
          cardOf: (postId) => held.cards.get(postId),
          relatedCardOf: (postId) => held.related.get(postId),
        },
        memos,
      }),
    [memberId, teamSlug, memos, held.cards, held.related],
  );
  const shownRows = held.chatWindow.rows;
  const shownStart = held.chatWindow.startProven;
  const computedMarks = useMemo(
    () =>
      conversationMarks({
        items: Array.map(shownRows, (entry) => streamMarkItem(entry, held.cards)),
        provenStart: shownStart,
      }),
    [shownRows, shownStart, held.cards],
  );
  const [marks, setMarks] = useState(computedMarks);

  if (!sameMarks(marks, computedMarks)) setMarks(computedMarks);

  return { chatWindow: held.chatWindow, membership, flash, rows, marks };
};
