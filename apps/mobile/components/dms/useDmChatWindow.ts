import type { ChatLanded, UnreadRange } from "@/hooks/chat/types";
import type { CapturedOpeningRead } from "./dmUnreadRange";
import type { DmCursor, DmMessage } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { DM_MESSAGES_PAGE_SIZE, queries } from "@reintersect/zero";
import { useState } from "react";
import { useChatWindow } from "@/hooks/chat/useChatWindow";
import { dmCursorOf, dmMessagesPage, dmSeedPage, dmSingleMessage } from "./dmChatPreload";
import {
  captureOpeningRead,
  dmPosition,
  isOpeningRangeSettled,
  openingUnreadRange,
} from "./dmUnreadRange";

interface DmUnreadRangeOptions {
  readonly partnerId: string;
  readonly permalinked: boolean;
}

const useDmOpeningUnreadRange = ({ partnerId, permalinked }: DmUnreadRangeOptions) => {
  const [conversation, conversationDetails] = useQuery(
    queries.people.conversation({ fromMemberId: partnerId }),
  );
  const [captured, setCaptured] = useState<CapturedOpeningRead | undefined>(undefined);
  const [settled, setSettled] = useState<UnreadRange | null | undefined>(
    permalinked ? null : undefined,
  );
  const confirmed = conversationDetails.type !== "unknown";
  const counted = conversation !== undefined || confirmed;
  const live = counted
    ? {
        unread: conversation?.unreadCount ?? 0,
        lastReadMessageId: conversation?.lastReadMessageId ?? null,
      }
    : undefined;
  const capture = captureOpeningRead({ captured, live, confirmed });
  const read = capture?.read ?? live;
  const [seed, seedDetails] = useQuery(
    settled === undefined && (read === undefined || read.unread > 0) && dmSeedPage(partnerId),
  );

  if (capture !== captured) setCaptured(capture);
  if (settled !== undefined) return settled;

  const range = openingUnreadRange({
    read,
    newestFirst: seed ?? [],
    seed: seedDetails.type,
    pageSize: DM_MESSAGES_PAGE_SIZE,
    partnerId,
  });
  const reconciled = capture?.confirmed ?? false;
  if (range !== undefined && reconciled && isOpeningRangeSettled(read, seedDetails.type)) {
    setSettled(range);
  }

  return range;
};

export interface DmChatWindowOptions {
  readonly partnerId: string;
  readonly permalinkId: string | null;
  readonly onLanded: (landed: ChatLanded) => void;
  readonly onReachedEnd: () => void;
}

export const useDmChatWindow = ({
  partnerId,
  permalinkId,
  onLanded,
  onReachedEnd,
}: DmChatWindowOptions) => {
  const range = useDmOpeningUnreadRange({ partnerId, permalinked: permalinkId !== null });

  return useChatWindow<DmMessage, DmCursor>({
    scope: partnerId,
    pageSize: DM_MESSAGES_PAGE_SIZE,
    openAt: permalinkId,
    pageQuery: (args) => dmMessagesPage({ partnerId, args }),
    singleQuery: (key) => dmSingleMessage({ partnerId, id: key }),
    keyOf: (message) => message.id,
    cursorOf: dmCursorOf,
    unread: {
      range,
      positionOf: dmPosition,
      isOwn: (message) => message.fromMemberId !== partnerId,
    },
    onLanded,
    onReachedEnd,
  });
};
