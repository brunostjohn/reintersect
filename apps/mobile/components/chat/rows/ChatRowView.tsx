/** @jsxImportSource react */
import type { ChatNeighbour, ConversationMark } from "@/components/chat/model/chatGrouping";
import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups, ChatRowSlots } from "./types";
import { memo } from "react";
import { View } from "react-native";
import {
  chatRowKey,
  chatRowTime,
  continuesChatGroup,
  startsChatDay,
} from "@/components/chat/model/chatGrouping";
import { ChatAnchorRow } from "./ChatAnchorRow";
import { ChatCallRow } from "./ChatCallRow";
import { ChatDaySeparator } from "./ChatDaySeparator";
import { ChatMessageRow } from "./ChatMessageRow";
import { ChatSystemRow } from "./ChatSystemRow";
import { ChatUnreadDivider } from "./ChatUnreadDivider";

export interface ChatRowViewProps {
  row: ChatRow;
  previous: ChatNeighbour;
  mark: ConversationMark;
  isFirstUnread: boolean;
  callbacks: ChatRowCallbacks;
  replyTargetId: string | null;
  flash: ChatRowFlash | null;
  now?: number;
  lookups?: ChatRowLookups;
  slots?: ChatRowSlots;
}

interface ChatRowBodyProps extends Omit<ChatRowViewProps, "isFirstUnread" | "replyTargetId"> {
  firstUnread: boolean;
  isReplyTarget: boolean;
}

const ChatRowBodyView = ({
  row,
  previous,
  mark,
  firstUnread,
  callbacks,
  isReplyTarget,
  flash,
  now,
  lookups,
  slots,
}: ChatRowBodyProps) => {
  if (row.kind === "message" && row.proactive !== null && slots?.renderProactive) {
    return slots.renderProactive(row, previous, flash);
  }
  if (row.kind === "message") {
    const message = (
      <ChatMessageRow
        row={row}
        grouped={continuesChatGroup({ row, previous, mark: "none", firstUnread })}
        chip={mark === "none" ? null : row.conversation}
        isReplyTarget={isReplyTarget}
        flash={flash}
        callbacks={callbacks}
        lookups={lookups}
        slots={slots}
      />
    );

    return slots?.wrapMessage ? slots.wrapMessage(row, message) : message;
  }
  if (row.kind === "anchor") {
    const anchor = <ChatAnchorRow row={row} flash={flash} callbacks={callbacks} now={now} />;

    return slots?.wrapAnchor ? slots.wrapAnchor(row, anchor) : anchor;
  }
  if (row.kind === "call") return <ChatCallRow row={row} flash={flash} callbacks={callbacks} />;

  return (
    <ChatSystemRow row={row} flash={flash} callbacks={callbacks} lookups={lookups} now={now} />
  );
};

const ChatRowBody = memo(ChatRowBodyView);

export const ChatRowView = ({
  isFirstUnread,
  flash,
  replyTargetId,
  ...props
}: ChatRowViewProps) => {
  const { row, previous, now, slots } = props;
  const key = chatRowKey(row);
  const body = (
    <ChatRowBody
      {...props}
      firstUnread={isFirstUnread}
      isReplyTarget={row.kind === "message" && replyTargetId === row.messageId}
      flash={flash?.key === key ? flash : null}
    />
  );

  return (
    <View testID={`chatRow-${key}`}>
      {startsChatDay({ row, previous }) ? (
        <ChatDaySeparator at={chatRowTime(row)} now={now} />
      ) : null}
      {isFirstUnread ? <ChatUnreadDivider /> : null}
      {slots?.wrapBody ? slots.wrapBody(row, body) : body}
    </View>
  );
};
