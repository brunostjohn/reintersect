/** @jsxImportSource react */
import { formatChatDay } from "@/components/chat/model/chatGrouping";
import { ChatDividerLine } from "./ChatDividerLine";

export interface ChatDaySeparatorProps {
  at: number;
  now?: number;
}

export const ChatDaySeparator = ({ at, now }: ChatDaySeparatorProps) => (
  <ChatDividerLine
    label={formatChatDay({ at, now: now ?? Date.now() })}
    testID="chatDaySeparator"
  />
);
